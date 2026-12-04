#!/usr/bin/env python3
"""Rewrite an OPT's nested term definitions into the standard OPT 1.4 form.

Archetype XML (and OPTs exported from it) nests the terms of one language:

    <term_definitions language="en"><items code="at0000"><items id="text">..</items></items>...</term_definitions>

The OPT 1.4 schema has one element per code instead:

    <term_definitions code="at0000"><items id="text">..</items></term_definitions>

EHRBase 2.33 answers an upload of the nested form with an opaque HTTP 500. The conversion is lossless
for single-language templates and idempotent. Usage: convert_opt_term_definitions.py FILE.opt [...]
"""

import sys
import xml.etree.ElementTree as ET

NS = "http://schemas.openehr.org/v1"
XSI = "http://www.w3.org/2001/XMLSchema-instance"
TAG = f"{{{NS}}}term_definitions"


def convert(root: ET.Element) -> int:
    """Convert in place; returns the number of nested blocks that were rewritten."""
    rewritten = 0
    for parent in root.iter():
        for i, child in reversed(list(enumerate(parent))):
            if child.tag != TAG or child.get("language") is None:
                continue
            if child.get("language") != "en":
                raise SystemExit(f"unsupported term_definitions language {child.get('language')!r}")
            flat = []
            for item in child:
                node = ET.Element(TAG, {"code": item.get("code", "")})
                node.extend(list(item))
                flat.append(node)
            parent[i : i + 1] = flat
            rewritten += 1
    return rewritten


def main(paths: list[str]) -> None:
    ET.register_namespace("", NS)
    ET.register_namespace("xsi", XSI)
    for path in paths:
        tree = ET.parse(path)
        n = convert(tree.getroot())
        ET.indent(tree, space="  ")
        tree.write(path, encoding="utf-8", xml_declaration=True)
        print(f"{path}: {n} nested term_definitions block(s) converted")


if __name__ == "__main__":
    main(sys.argv[1:])
