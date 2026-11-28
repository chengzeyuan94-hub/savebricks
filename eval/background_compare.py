"""Compare paired per-scene reports and apply the predeclared release guardrails."""
import argparse
import json
from collections import Counter
from pathlib import Path

BASE_MODES = ("gate", "head", "combined")
DENSE_MODES = ("dense-gate", "dense-combined")
FALLBACK_MODES = ("review-only", "review-head", "context-combined")
NAMES = {"gate": "背景判定与单件核对", "head": "非积木形状头", "combined": "背景判定、单件核对及非积木头",
         "dense-gate":"背景判定及密堆复核", "dense-combined":"背景判定、密堆复核及非积木头",
         "review-only":"普通/密堆全改单件核对", "review-head":"普通/密堆单件核对＋非积木头硬拒",
         "context-combined":"完整图像投票后输出通过双重背景判定及非积木头的提案"}
METRICS = ("images", "gt", "matched", "detections", "wrong_conf", "background_fp",
           "batch_background_fp", "batch_any_background")


def total(rows, when):
    counts = Counter()
    for row in rows:
        counts.update({name: row[when][name] for name in METRICS})
    return dict(counts)


def rate(count):
    return count["matched"] / max(1, count["gt"])


def summarize(directory, dense_eligible, include_fallback=False):
    snapshots = {}
    common_before = {}
    dense_before = {}
    modes = BASE_MODES + (DENSE_MODES if dense_eligible else ()) + (FALLBACK_MODES if include_fallback else ())
    for mode in modes:
        legacy = json.loads((directory / f"legacy-{mode}.json").read_text())["scenes"]
        surfaces = json.loads((directory / f"surfaces-{mode}.json").read_text())["scenes"]
        if len(legacy) != 270 or len(surfaces) != 21:
            raise ValueError("incomplete paired evaluation")
        rows = legacy + surfaces
        roster = {(r["group"],r["image"]):r["before"] for r in rows}
        if len(roster) != len(rows):
            raise ValueError("duplicate scene within one arm")
        if common_before and roster != common_before:
            raise ValueError("two arms used different baseline scenes or metrics")
        common_before = roster
        domains = {}
        for group in sorted({r["group"] for r in rows}):
            selected = [r for r in rows if r["group"] == group]
            domains[group] = {step:total(selected,step) for step in ("before","after")}
        for dom in ["synth","synth-bl","surfaces"]:
            selected = surfaces if dom == "surfaces" else [r for r in legacy if r["group"].split("/")[0] == dom]
            domains[dom] = {step:total(selected, step) for step in ("before","after")}
        if dense_eligible and mode != "head":
            dense = json.loads((directory / f"dense-surfaces-{mode}.json").read_text())["scenes"]
            dense_roster = {(r["group"],r["image"]):r["before"] for r in dense}
            group_sizes = Counter(r["group"] for r in dense)
            if (len(dense_roster) != len(dense) or len(group_sizes) != 3 or min(group_sizes.values()) < 2
                    or (dense_before and dense_roster != dense_before)):
                raise ValueError("missing, repeated or unpaired dense challenge scenes")
            dense_before = dense_roster
            domains["dense-surfaces"] = {step:total(dense,step) for step in ("before","after")}
        passed = all(rate(domains[d]["after"]) + .01 + 1e-12 >= rate(domains[d]["before"])
                     and domains[d]["after"]["wrong_conf"] <= domains[d]["before"]["wrong_conf"]
                     for d in ["synth","synth-bl"])
        snapshots[mode] = {"domains":domains, "legacy_accept":passed, "complete_near_background_policy":mode!="head",
                           "hard_background_rejection":mode!="review-only"}
    accepted = [m for m in modes if m not in {"head",*FALLBACK_MODES} and snapshots[m]["legacy_accept"]]
    if not accepted and include_fallback:
        accepted = [m for m in FALLBACK_MODES if m != "review-only" and snapshots[m]["legacy_accept"]]
    def rank(m):
        def failures(domain):
            counts = snapshots[m]["domains"][domain]["after"]
            return counts["batch_background_fp"], counts["background_fp"], -counts["matched"]
        main = failures("surfaces")
        return main + failures("dense-surfaces") if dense_eligible else main
    # Prefer the simpler gate if all three predeclared numerical comparisons tie.
    selected = min(accepted, key=rank) if accepted else None
    return {"selected":selected,"denseDevelopmentAccepted":dense_eligible,"fallbackEvaluated":include_fallback,
            "selectionCriteria":["both legacy domains recall drop <= .01 and wrong_conf does not rise",
            "complete near-background manual review and hard rejection of background","fewest potentially batch-confirmable surface false positives",
            "fewest majority-background proposals","most ground-truth matches",
            "if tied and dense eligible: same ordering on the independent real-SAM low-resolution challenge",
            "simpler pipeline in an exact tie",
            "only if no primary arm passes recall and wrong_conf, evaluate review-head and context-combined using the same numerical criteria; review-only is a non-rejecting ablation"],"modes":snapshots}


def table(res):
    arms = res["modes"]
    lines = ["# 背景拒绝配对评测", "",
             "两种旧验证域沿用已有训练留出定义，synth 180 张、synth-bl 90 张。独立材质验证用 6 个既有 test 场景的渲染前景，各配木地板、地毯、浅色桌面，并为每种材质加一张纯背景，共 21 张。全部使用真实 SAM 提案、同一形状头权重、相同上传分辨率和分类参数。各配置复用同一原始 SAM 掩膜与 DINO 裁剪特征，并按各自的同图投票规则计算形状和颜色。", "",
             "召回按 IoU≥0.5 一对一匹配计算，拥挤场景沿用可见比例≥0.6 的目标定义，目标模具限项目的 23 类。自信错误包括提案对应错型、非目标及无匹配时仍自信报出目录模具。", "",
             "## 旧验证集", "",
             "| 数据域 | 图数 | 目标数 | 配置 | 匹配数 | 检测召回 | 相对基线（百分点） | 自信错误 |",
             "|---|---:|---:|---|---:|---:|---:|---:|"]
    for group in ["synth","synth/train-spread","synth/train-crowded","synth-bl","synth-bl/train-spread","synth-bl/train-crowded"]:
        before = arms["gate"]["domains"][group]["before"]
        for m in ("before", *arms):
            v = before if m=="before" else arms[m]["domains"][group]["after"]
            lines.append(f'| {group} | {v["images"]} | {v["gt"]} | {NAMES.get(m,"基线")} | {v["matched"]} | {rate(v):.2%} | {(rate(v)-rate(before))*100:+.2f} | {v["wrong_conf"]} |')
    lines += ["","## 独立材质验证","",
              "背景误检为完整 SAM 掩膜中超过半数像素属于真实背景的提案。潜在批量误检为其中进入不确定核对、第一猜为实际模具且分数≥0.05 的个数，是当需求槽位和颜色都合适时的上限。它不等于某个目标图纸实际展示或用户已经入库的件数。", "",
              "| 材质 | 图数 | 配置 | 背景误检 | 每张误检 | 潜在批量误检 | 自信错误 | 匹配 / 目标 | 召回 |",
              "|---|---:|---|---:|---:|---:|---:|---:|---:|"]
    for group in ("wood","carpet","light-table","surfaces"):
        for m in ("before",*arms):
            v = arms["gate"]["domains"][group]["before"] if m=="before" else arms[m]["domains"][group]["after"]
            lines.append(f'| {group} | {v["images"]} | {NAMES.get(m,"基线")} | {v["background_fp"]} | {v["background_fp"]/v["images"]:.2f} | {v["batch_background_fp"]} | {v["wrong_conf"]} | {v["matched"]} / {v["gt"]} | {rate(v):.2%} |')
    if res["denseDevelopmentAccepted"]:
        lines += ["","## 低清密堆验证","","21 张主材质场景的三项指标全部相同时，按预先登记的顺序在单独的真实 SAM 密堆上比较。","",
                  "| 配置 | 图数 | 背景误检 | 潜在批量误检 | 匹配 / 目标 |",
                  "|---|---:|---:|---:|---:|"]
        for m in ("before", *(arm for arm in arms if arm!="head")):
            v = arms["gate"]["domains"]["dense-surfaces"]["before"] if m == "before" else arms[m]["domains"]["dense-surfaces"]["after"]
            lines.append(f'| {NAMES.get(m,"基线")} | {v["images"]} | {v["background_fp"]} | {v["batch_background_fp"]} | {v["matched"]}/{v["gt"]} |')
    lines += ["","## 选型","",
              "两个旧域分别检查召回下降不超过 1 个百分点、自信错误不增加。通过这两项并带近背景单件核对的配置，先比较材质验证的潜在批量误检，再比较背景误检，最后比较匹配数。单独的非积木头是消融项。"]
    if res["fallbackEvaluated"]:
        lines += ["","原始的四种带近背景保护的完整配置均在 synth 上额外产生一个自信错误。三项兜底同样检查全部 270 张旧验证、21 张主材质与 6 张低清密堆。保留整图投票的方案先判定背景，再用原始提案算一次形状和颜色，最后仅输出筛选后的提案。普通及密堆背景判定全部转单件核对的方案中，带非积木头的一项仍然硬拒确定的背景；纯单件核对的一项只用于消融，全部提案均会返回，故不参与部署选型。"]
    lines += ["", "本次选择 **"+NAMES[res["selected"]]+"**。" if res["selected"] else "完整配置均未通过门槛，暂不发布。"]
    return "\n".join(lines)+"\n"


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("directory", type=Path)
    ap.add_argument("--dense-eligible", action="store_true", help="only after the independent dense development holdout passes")
    ap.add_argument("--fallback", action="store_true", help="also evaluate the predeclared context-preserving / manual-review fallback policies")
    args = ap.parse_args()
    report = summarize(args.directory, args.dense_eligible, args.fallback)
    (args.directory/"paired-validation.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    (args.directory/"paired-validation.md").write_text(table(report))
