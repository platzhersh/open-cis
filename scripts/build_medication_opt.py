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
        with urllib.request.urlopen(url, timeout=60) as r:  # noqa: S310 (fixed https CKM host)
            return r.read()

    cid = get(f"{CKM}/citeable-identifier/{archetype_id}").decode().strip()
    return ET.fromstring(get(f"{CKM}/{cid}/xml"))


def as_root(archetype: ET.Element, template_id: str | None = None) -> ET.Element:
    """The archetype definition as a template node: + archetype_id, [template_id], term_definitions."""
    node = copy.deepcopy(archetype.find(q("definition")))
    node.set(XSI_TYPE, "C_ARCHETYPE_ROOT")
    aid = ET.SubElement(node, q("archetype_id"))
    ET.SubElement(aid, q("value")).text = archetype.find(f"{q('archetype_id')}/{q('value')}").text
    if template_id:
        tid = ET.SubElement(node, q("template_id"))
        ET.SubElement(tid, q("value")).text = template_id
    for terms in archetype.find(q("ontology")).findall(q("term_definitions")):
        if terms.get("language") == "en":
            node.append(copy.deepcopy(terms))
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
        if el.findtext(q("node_id")) == element_node_id and el.findtext(q("rm_type_name")) == "ELEMENT":
            value_attr = next(a for a in el.findall(q("attributes")) if a.findtext(q("rm_attribute_name")) == "value")
            text = next(c for c in value_attr.findall(q("children")) if c.findtext(q("rm_type_name")) == "DV_TEXT")
            coded = copy.deepcopy(text)
            coded.find(q("rm_type_name")).text = "DV_CODED_TEXT"
            value_attr.append(coded)
            return
    raise SystemExit(f"element {element_node_id} not found")


def content_attribute(child: ET.Element) -> ET.Element:
    attr = ET.Element(q("attributes"), {XSI_TYPE: "C_MULTIPLE_ATTRIBUTE"})
    ET.SubElement(attr, q("rm_attribute_name")).text = "content"
    ex = ET.SubElement(attr, q("existence"))
    for tag, val in (("lower_included", "true"), ("upper_included", "true"), ("lower_unbounded", "false"),
                     ("upper_unbounded", "false"), ("lower", "0"), ("upper", "1")):
        ET.SubElement(ex, q(tag)).text = val
    child.tag = q("children")
    attr.append(child)
    card = ET.SubElement(attr, q("cardinality"))
    ET.SubElement(card, q("is_ordered")).text = "false"
    ET.SubElement(card, q("is_unique")).text = "false"
    iv = ET.SubElement(card, q("interval"))
    for tag, val in (("lower_included", "true"), ("lower_unbounded", "false"), ("upper_unbounded", "true"), ("lower", "0")):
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
    fill_slot(dosage_root, "at0037", timing_root)
    direction_root = as_root(direction)
    fill_slot(direction_root, "at0176", dosage_root)
    instr_root = as_root(instr)
    fill_slot(instr_root, "at0177", direction_root)
    add_coded_text_alternative(instr_root, "at0070")

    definition = as_root(comp, TEMPLATE_ID)
    definition.attrib.pop(XSI_TYPE)  # the template root is a plain definition, like the other OPTs
    # keep ordering valid: attributes come before archetype_id
    tail = [e for e in definition if e.tag in (q("archetype_id"), q("template_id"), q("term_definitions"))]
    for e in tail:
        definition.remove(e)
    definition.append(content_attribute(instr_root))
    for e in tail:
        definition.append(e)

    tpl = ET.Element(q("template"))
    lang = ET.SubElement(tpl, q("language"))
    ET.SubElement(ET.SubElement(lang, q("terminology_id")), q("value")).text = "ISO_639-1"
    ET.SubElement(lang, q("code_string")).text = "en"
    desc = ET.SubElement(tpl, q("description"))
    ET.SubElement(desc, q("original_author"), {"id": "Original Author"}).text = "Open CIS"
    ET.SubElement(desc, q("lifecycle_state")).text = "Initial"
    det = ET.SubElement(desc, q("details"))
    dl = ET.SubElement(det, q("language"))
    ET.SubElement(ET.SubElement(dl, q("terminology_id")), q("value")).text = "ISO_639-1"
    ET.SubElement(dl, q("code_string")).text = "en"
    ET.SubElement(det, q("purpose")).text = "Medication orders (one composition per order) for Open CIS"
    ET.SubElement(ET.SubElement(tpl, q("uid")), q("value")).text = str(
        uuid.uuid5(uuid.NAMESPACE_URL, f"open-cis:{TEMPLATE_ID}")  # stable across rebuilds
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
