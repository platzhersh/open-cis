#!/usr/bin/env python3
"""Assemble the Open CIS medication template (OPT 1.4) from openEHR CKM archetypes.

    python scripts/build_medication_opt.py [--out "api/templates/Open CIS - Medication List.v1.opt"]

Archetypes are fetched from the public CKM (https://ckm.openehr.org) as XML and flattened into one
operational template: COMPOSITION.medication_list.v1
  └ INSTRUCTION.medication_order.v3
      └ CLUSTER.therapeutic_direction.v1 (slot at0177)
          └ CLUSTER.dosage.v2 (slot at0176)
              └ CLUSTER.timing_daily.v1 (slot at0037)

Template-level change: the medication item (at0070) accepts DV_CODED_TEXT in addition to DV_TEXT so a
drug picked from the terminology lookup can be stored coded.

The result is a *draft*: it must be validated with `oehrpy-validate-opt` and uploaded to EHRBase,
whose web template then confirms the FLAT paths used in api/src/medications/flat.py.
"""

import argparse
import copy
import re
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path

NS = "http://schemas.openehr.org/v1"
XSI = "http://www.w3.org/2001/XMLSchema-instance"
CKM = "https://ckm.openehr.org/ckm/rest/v1/archetypes"
TEMPLATE_ID = "Open CIS - Medication List.v1"

ET.register_namespace("", NS)
ET.register_namespace("xsi", XSI)


def q(tag: str) -> str:
    return f"{{{NS}}}{tag}"


XSI_TYPE = f"{{{XSI}}}type"


def fetch(archetype_id: str) -> ET.Element:
    def get(url: str) -> bytes:
        with urllib.request.urlopen(url, timeout=60) as r:
            return r.read()

    cid = get(f"{CKM}/citeable-identifier/{archetype_id}").decode().strip()
    return ET.fromstring(get(f"{CKM}/{cid}/xml"))


# Nodes kept per archetype. Everything else (medication safety, dispense directions, structured
# body site, ...) is dropped so the template stays small and its FLAT surface reviewable.
KEEP: dict[str, set[str]] = {
    "openEHR-EHR-COMPOSITION.medication_list.v1": {"at0000"},
    "openEHR-EHR-INSTRUCTION.medication_order.v3": {
        "at0000",
        "at0001",
        "at0002",  # instruction / activity / tree
        "at0070",
        "at0091",
        "at0044",  # medication item, route, additional instruction
        "at0177",  # therapeutic direction (slot, filled below)
        "at0113",
        "at0012",
        "at0013",
        "at0016",  # order details: start, stop, stop criterion
        "at0005",
        "at0004",  # protocol: order identifier
    },
    "openEHR-EHR-CLUSTER.therapeutic_direction.v1": {"at0000", "at0176"},
    "openEHR-EHR-CLUSTER.dosage.v2": {"at0000", "at0144", "at0037"},
    "openEHR-EHR-CLUSTER.timing_daily.v1": {"at0000", "at0027"},
}


def prune(archetype: ET.Element) -> None:
    """Drop every node of the archetype definition that is not in KEEP (and what that empties)."""
    keep = KEEP[archetype.findtext(f"{q('archetype_id')}/{q('value')}")]
    definition = archetype.find(q("definition"))

    def walk(node: ET.Element) -> None:
        for attr in node.findall(q("attributes")):
            for child in attr.findall(q("children")):
                nid = child.findtext(q("node_id"))
                if nid and nid not in keep:
                    attr.remove(child)
                else:
                    walk(child)
            if not attr.findall(q("children")):
                node.remove(attr)
        # a structural container left without content has nothing to offer
        for attr in node.findall(q("attributes")):
            for child in attr.findall(q("children")):
                empty = not child.findall(q("attributes"))
                if (
                    empty
                    and child.findtext(q("node_id"))
                    and child.findtext(q("rm_type_name")) in {"ITEM_TREE", "CLUSTER"}
                    and child.get(XSI_TYPE) != "ARCHETYPE_SLOT"
                ):
                    attr.remove(child)

    walk(definition)
    for attr in definition.findall(
        q("attributes")
    ):  # an emptied attribute after the cleanup above
        if not attr.findall(q("children")):
            definition.remove(attr)

    # keep only the term definitions that are still referenced
    used = set(re.findall(r"\bat\d{4}\b", ET.tostring(definition, encoding="unicode")))
    for terms in archetype.find(q("ontology")).findall(q("term_definitions")):
        for item in list(terms):
            if item.get("code") not in used:
                terms.remove(item)


def as_root(archetype: ET.Element, template_id: str | None = None) -> ET.Element:
    """The archetype definition as a template node: + archetype_id, [template_id], term_definitions."""
    prune(archetype)
    node = copy.deepcopy(archetype.find(q("definition")))
    node.set(XSI_TYPE, "C_ARCHETYPE_ROOT")
    aid = ET.SubElement(node, q("archetype_id"))
    ET.SubElement(aid, q("value")).text = archetype.find(
        f"{q('archetype_id')}/{q('value')}"
    ).text
    if template_id:
        tid = ET.SubElement(node, q("template_id"))
        ET.SubElement(tid, q("value")).text = template_id
    # OPT 1.4 form: one <term_definitions code="at0000"> per code (the archetype XML nests them
    # as <term_definitions language="en"><items code=...>, which EHRBase 2.33 rejects with a 500)
    for terms in archetype.find(q("ontology")).findall(q("term_definitions")):
        if terms.get("language") == "en":
            for item in terms:
                node.append(ET.Element(q("term_definitions"), {"code": item.get("code")}))
                node[-1].extend(copy.deepcopy(list(item)))
    return node


def fill_slot(parent: ET.Element, node_id: str, root: ET.Element) -> None:
    """Replace the ARCHETYPE_SLOT `node_id` below `parent` with `root`, keeping the slot's occurrences."""
    for attr in parent.iter(q("attributes")):
        for i, child in enumerate(list(attr)):
            if (
                child.tag == q("children")
                and child.get(XSI_TYPE) == "ARCHETYPE_SLOT"
                and child.findtext(q("node_id")) == node_id
            ):
                root.find(q("occurrences")).clear()
                for el in child.find(q("occurrences")):
                    root.find(q("occurrences")).append(el)
                attr.remove(child)
                attr.insert(i, root)
                root.tag = q("children")
                return
    raise SystemExit(f"slot {node_id} not found")


def add_coded_text_alternative(node: ET.Element, element_node_id: str) -> None:
    """Let ELEMENT `element_node_id` take a DV_CODED_TEXT as well as DV_TEXT."""
    for el in node.iter(q("children")):
        if (
            el.findtext(q("node_id")) == element_node_id
            and el.findtext(q("rm_type_name")) == "ELEMENT"
        ):
            value_attr = next(
                a
                for a in el.findall(q("attributes"))
                if a.findtext(q("rm_attribute_name")) == "value"
            )
            text = next(
                c
                for c in value_attr.findall(q("children"))
                if c.findtext(q("rm_type_name")) == "DV_TEXT"
            )
            coded = copy.deepcopy(text)
            coded.find(q("rm_type_name")).text = "DV_CODED_TEXT"
            value_attr.append(coded)
            return
    raise SystemExit(f"element {element_node_id} not found")


def drop_value_alternatives(
    node: ET.Element, element_node_id: str, rm_prefix: str
) -> None:
    """Remove the value types starting with `rm_prefix` (e.g. the dose *range*) from an ELEMENT."""
    for el in node.iter(q("children")):
        if (
            el.findtext(q("node_id")) == element_node_id
            and el.findtext(q("rm_type_name")) == "ELEMENT"
        ):
            for attr in el.findall(q("attributes")):
                for c in attr.findall(q("children")):
                    if (c.findtext(q("rm_type_name")) or "").startswith(rm_prefix):
                        attr.remove(c)
            return
    raise SystemExit(f"element {element_node_id} not found")


def content_attribute(child: ET.Element) -> ET.Element:
    attr = ET.Element(q("attributes"), {XSI_TYPE: "C_MULTIPLE_ATTRIBUTE"})
    ET.SubElement(attr, q("rm_attribute_name")).text = "content"
    ex = ET.SubElement(attr, q("existence"))
    for tag, val in (
        ("lower_included", "true"),
        ("upper_included", "true"),
        ("lower_unbounded", "false"),
        ("upper_unbounded", "false"),
        ("lower", "0"),
        ("upper", "1"),
    ):
        ET.SubElement(ex, q(tag)).text = val
    child.tag = q("children")
    attr.append(child)
    card = ET.SubElement(attr, q("cardinality"))
    ET.SubElement(card, q("is_ordered")).text = "false"
    ET.SubElement(card, q("is_unique")).text = "false"
    iv = ET.SubElement(card, q("interval"))
    for tag, val in (
        ("lower_included", "true"),
        ("lower_unbounded", "false"),
        ("upper_unbounded", "true"),
        ("lower", "0"),
    ):
        ET.SubElement(iv, q(tag)).text = val
    return attr


def build() -> ET.ElementTree:
    comp = fetch("openEHR-EHR-COMPOSITION.medication_list.v1")
    instr = fetch("openEHR-EHR-INSTRUCTION.medication_order.v3")
    direction = fetch("openEHR-EHR-CLUSTER.therapeutic_direction.v1")
    dosage = fetch("openEHR-EHR-CLUSTER.dosage.v2")
    timing = fetch("openEHR-EHR-CLUSTER.timing_daily.v1")

    timing_root = as_root(timing)
    dosage_root = as_root(dosage)
    drop_value_alternatives(
        dosage_root, "at0144", "DV_INTERVAL"
    )  # a single dose, not a range
    fill_slot(dosage_root, "at0037", timing_root)
    direction_root = as_root(direction)
    fill_slot(direction_root, "at0176", dosage_root)
    instr_root = as_root(instr)
    fill_slot(instr_root, "at0177", direction_root)
    add_coded_text_alternative(instr_root, "at0070")

    definition = as_root(comp, TEMPLATE_ID)
    definition.attrib.pop(
        XSI_TYPE
    )  # the template root is a plain definition, like the other OPTs
    # keep ordering valid: attributes come before archetype_id
    tail = [
        e
        for e in definition
        if e.tag in (q("archetype_id"), q("template_id"), q("term_definitions"))
    ]
    for e in tail:
        definition.remove(e)
    definition.append(content_attribute(instr_root))
    for e in tail:
        definition.append(e)

    tpl = ET.Element(q("template"))
    lang = ET.SubElement(tpl, q("language"))
    ET.SubElement(
        ET.SubElement(lang, q("terminology_id")), q("value")
    ).text = "ISO_639-1"
    ET.SubElement(lang, q("code_string")).text = "en"
    desc = ET.SubElement(tpl, q("description"))
    ET.SubElement(
        desc, q("original_author"), {"id": "Original Author"}
    ).text = "Open CIS"
    ET.SubElement(desc, q("lifecycle_state")).text = "Initial"
    det = ET.SubElement(desc, q("details"))
    dl = ET.SubElement(det, q("language"))
    ET.SubElement(ET.SubElement(dl, q("terminology_id")), q("value")).text = "ISO_639-1"
    ET.SubElement(dl, q("code_string")).text = "en"
    ET.SubElement(
        det, q("purpose")
    ).text = "Medication orders (one composition per order) for Open CIS"
    ET.SubElement(ET.SubElement(tpl, q("uid")), q("value")).text = str(
        uuid.uuid5(
            uuid.NAMESPACE_URL, f"open-cis:{TEMPLATE_ID}"
        )  # stable across rebuilds
    )
    ET.SubElement(ET.SubElement(tpl, q("template_id")), q("value")).text = TEMPLATE_ID
    ET.SubElement(tpl, q("concept")).text = TEMPLATE_ID
    tpl.append(definition)
    ET.indent(tpl, space="  ")
    return ET.ElementTree(tpl)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=f"api/templates/{TEMPLATE_ID}.opt")
    args = ap.parse_args()
    build().write(Path(args.out), encoding="utf-8", xml_declaration=True)
    print(f"wrote {args.out}")
