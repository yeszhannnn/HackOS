"""Adds motion to the generated deck: Morph transitions between slides and staggered
entrance animations that play automatically after each transition.

Shape naming convention (set as objectName in build_deck.js):
  a<N>-…  fade up        r<N>-…  fade in from the right        s<N>-…  fade + scale in
  !!…     never animated: same-named shapes on neighbouring slides morph instead
N is the stagger step (N × 130 ms). Shapes sharing N appear together.

    python add_motion.py Qala_AI_pitch.pptx
"""
import re
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

STEP_MS = 130
TRANSITION = (
    '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
    '<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">'
    '<p:transition xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" spd="slow" p14:dur="1200">'
    '<p159:morph option="byObject"/></p:transition></mc:Choice>'
    '<mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>'
)


class Ids:
    def __init__(self, start: int):
        self.n = start

    def __call__(self) -> int:
        self.n += 1
        return self.n


def tav(attr: str, frm: str, to: str, ctn: int, spid: str, dur: int) -> str:
    return (
        f'<p:anim calcmode="lin" valueType="num"><p:cBhvr><p:cTn id="{ctn}" dur="{dur}" decel="100000" fill="hold"/>'
        f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>{attr}</p:attrName></p:attrNameLst></p:cBhvr>'
        f'<p:tavLst><p:tav tm="0"><p:val><p:strVal val="{frm}"/></p:val></p:tav>'
        f'<p:tav tm="100000"><p:val><p:strVal val="{to}"/></p:val></p:tav></p:tavLst></p:anim>'
    )


def effect(kind: str, spid: str, delay: int, nid: Ids) -> str:
    dur = {"a": 700, "r": 900, "s": 1000}[kind]
    head = nid()
    parts = [
        f'<p:set><p:cBhvr><p:cTn id="{nid()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
        f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>'
        f'</p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>',
        f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{nid()}" dur="{dur}"/>'
        f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>',
    ]
    if kind == "a":
        parts.append(tav("ppt_y", "#ppt_y+0.035", "#ppt_y", nid(), spid, dur))
    elif kind == "r":
        parts.append(tav("ppt_x", "#ppt_x+0.07", "#ppt_x", nid(), spid, dur))
    else:
        parts.append(tav("ppt_w", "#ppt_w*0.86", "#ppt_w", nid(), spid, dur))
        parts.append(tav("ppt_h", "#ppt_h*0.86", "#ppt_h", nid(), spid, dur))
    return (
        f'<p:par><p:cTn id="{head}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" nodeType="withEffect">'
        f'<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{"".join(parts)}</p:childTnLst></p:cTn></p:par>'
    )


def timing(targets: list[tuple[str, str, int]]) -> str:
    nid = Ids(4)
    effects = "".join(effect(k, spid, step * STEP_MS, nid) for k, spid, step in targets)
    return (
        '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
        '<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>'
        '<p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>'
        '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst>'
        f'<p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{effects}'
        '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>'
        '</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
        '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>'
        '</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>'
    )


def process_slide(xml: str) -> str:
    targets = []
    for spid, name in re.findall(r'<p:cNvPr id="(\d+)" name="([^"]*)"', xml):
        m = re.match(r"^([ars])(\d+)-", name)
        if m:
            targets.append((m.group(1), spid, int(m.group(2))))
    xml = re.sub(r"<p:timing>.*?</p:timing>", "", xml, flags=re.S)
    xml = re.sub(r"<mc:AlternateContent[^>]*>.*?</mc:AlternateContent>", "", xml, flags=re.S)
    xml = re.sub(r"<p:transition.*?</p:transition>", "", xml, flags=re.S)
    extra = TRANSITION + (timing(sorted(targets, key=lambda t: t[2])) if targets else "")
    if "</p:clrMapOvr>" in xml:
        return xml.replace("</p:clrMapOvr>", "</p:clrMapOvr>" + extra, 1)
    return xml.replace("</p:cSld>", "</p:cSld>" + extra, 1)


def main(path: str) -> None:
    src = Path(path)
    tmp = Path(tempfile.mkdtemp())
    with zipfile.ZipFile(src) as z:
        z.extractall(tmp)
        names = z.namelist()
    for f in sorted((tmp / "ppt" / "slides").glob("slide*.xml")):
        f.write_text(process_slide(f.read_text(encoding="utf-8")), encoding="utf-8")
    out = src.with_suffix(".tmp.pptx")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for n in names:  # keep the original part order ([Content_Types].xml first)
            z.write(tmp / n, n)
    shutil.move(out, src)
    shutil.rmtree(tmp)
    print("motion added:", src)


if __name__ == "__main__":
    main(sys.argv[1])
