"""Render portable Agent Skills using only the approved public release assets."""
import ast
import hashlib
import json
import re
import stat
import subprocess
import tempfile
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

UPSTREAM = "Talen-Labs/talen-api-skill"
LINK = "https://github.com/" + UPSTREAM
ORG = "Talen-Labs/skills"
ROOT = Path(__file__).resolve().parents[1]
MAX_SIZE = 16 * 1024 * 1024
PRIVATE = re.compile(
    rb"(?:skh_|clh_|sk-|trl_wb_|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{16,}"
    rb"|-----BEGIN [A-Z ]*PRIVATE KEY-----|Bearer [a-z0-9._-]{20,}"
    rb"|(?:api_key|app_secret|access_token)[\"']?\s*[:=]\s*[\"']?[\w.-]{16,}"
    rb"|/(?:Users|home)/[^/\s]+/", re.I)


def sha(content):
    return hashlib.sha256(content).hexdigest()


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def official_skills(source):
    # The original build manifest is the only list, including for future releases.
    tree = ast.parse((source / "tooling/build_skills.py").read_bytes())
    assignments = [n.value for n in tree.body if isinstance(n, ast.Assign)
                   and any(isinstance(k, ast.Name) and k.id == "EXTRAS" for k in n.targets)]
    require(len(assignments) == 1, "Expected the EXTRAS manifest")
    entries = ast.literal_eval(assignments[0])
    require(isinstance(entries, dict) and "talenlabs" in entries, "Missing primary skill")
    for slug in entries:
        require(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) and len(slug) <= 64
                and slug != "talen-agent", "Invalid skill identifier")
    return entries


def check_assets(assets, slugs):
    expected = {s + ".zip" for s in slugs}
    found = {p.name for p in assets.glob("*.zip")}
    require(found - {"talen-agent.zip"} == expected, "Release and EXTRAS differ")
    checks = {}
    for line in (assets / "SHA256SUMS").read_text().splitlines():
        digest, name = line.split("  ", 1)
        require(name not in checks and name in found, "Duplicate or unknown release asset")
        checks[name] = digest
    require(set(checks) == found, "Incomplete release checksums")
    for name, digest in checks.items():
        path = assets / name
        require(not path.is_symlink() and path.stat().st_size <= MAX_SIZE, "Invalid archive")
        require(sha(path.read_bytes()) == digest, "Checksum mismatch for " + name)
    return checks


def read_package(path, slug):
    files = {}
    with ZipFile(path) as z:
        require(sum(f.file_size for f in z.infolist()) <= MAX_SIZE, "Package too large")
        for f in z.infolist():
            rel = f.filename.removeprefix(slug + "/")
            safe = re.fullmatch(r"SKILL\.md|LICENSE|(?:references|scripts)/(?:[\w-]+/)*[\w.-]+\.(?:md|py|mjs)", rel)
            require(safe and f.filename == slug + "/" + rel and rel not in files
                    and not stat.S_ISLNK(f.external_attr >> 16), "Unexpected ZIP member")
            content = z.read(f)
            content.decode("utf-8")
            require(not PRIVATE.search(content), "Sensitive data in " + rel)
            files[rel] = content
    require({"SKILL.md", "scripts/cli.mjs", "references/billing.md", "LICENSE"} <= files.keys(),
            "Incomplete skill " + slug)
    return files


def portable(text):
    return (text.replace("WorkBuddy 的模型积分由其平台单独计算", "客户端模型费用由所在平台单独计算")
            .replace("要在 WorkBuddy 使用账号点数", "要在当前客户端使用账号点数")
            .replace("WorkBuddy 的模型积分单独计算", "客户端的模型费用单独计算"))


def convert(files, slug):
    # Source templates use plain, single-line scalar fields. Omit market-specific keys.
    start, header, body = files["SKILL.md"].decode().split("---\n", 2)
    require(start == "", "Missing frontmatter")
    fields = dict(re.findall(r"^([a-z_]+):[ \t]+(.+)$", header, re.M))
    require(fields.get("name") == slug, "Wrong skill name")
    name, version = fields["display_name"], fields["version"]
    require(re.fullmatch(r"\d+\.\d+\.\d+", version), "Invalid version")
    zh = portable(fields["description"].split("在线查询按官网扣点")[0].strip())
    en = fields.get("description_en", "")
    desc = portable((zh + " " + en).strip())
    require(desc and len(desc) <= 1024 and not any(c in desc for c in "<>"), "Invalid description")
    meta = {"title": name, "version": version, "author": "TalenLabs"}
    front = ["---", "name: " + slug, "description: " + json.dumps(desc, ensure_ascii=False),
             "license: MIT", "metadata:"]
    front += ["  " + k + ": " + json.dumps(v, ensure_ascii=False) for k, v in meta.items()]
    files["SKILL.md"] = ("\n".join(front + ["---", portable(body)])).encode()
    bill = portable(files["references/billing.md"].decode())
    files["references/billing.md"] = bill.encode()
    return dict(slug=slug, title=name, version=version, description=zh, english=en)


def readme(items, commit, core):
    rows = []
    for item in items:
        s = item["slug"]
        title = item["title"].replace("|", "&#124;")
        desc = item["description"].replace("|", "&#124;")
        rows.append(f"| [{title}](skills/{s}/SKILL.md) | {desc} | `{s}` |")
    table = "\n".join(rows)
    return f"""# TalenLabs Agent Skills

把社媒链接、关键词和已有数据整理成可核对的评论分析、视频笔记、选题清单和运营报表。可安装通用版，也可以只选一项任务。

[官网工具](https://api.talenlabs.com/api-hub/creator-tools) · [接入指南](https://api.talenlabs.com/api-hub/agent) · [WorkBuddy 安装包]({LINK}/releases/latest) · [English](#english)

## 安装

使用 Node.js 22.20 或更高版本运行 [Skills CLI](https://github.com/vercel-labs/skills)。先查看清单，再按需安装。

```bash
npx skills add {ORG} --list
npx skills add {ORG} --skill talenlabs
```

安装专项技能时，把最后的 `talenlabs` 换成下表的安装名。只需要一个功能时，直接安装对应技能即可。

## 共 {len(items)} 款技能

| 技能 | 能做什么 | 安装名 |
| --- | --- | --- |
{table}

## 使用和费用

> 帮我看这篇小红书笔记的评论，列出读者最常问的问题，附上原话。先告诉我查询需要多少点。

将公开链接附在问题后。只分析已有材料时，无需调用 TalenLabs 在线服务。在线查询会将必要的链接、关键词或其他已授权输入发送给 TalenLabs，查询前可核对预计用量。数据范围以实际返回为准。

- 运行技能需要 Node.js 18.12 或更高版本。可选的本地评论统计和飞书写入脚本需要 Python 3。
- [额度与账号说明](skills/talenlabs/references/billing.md)适用于整个系列。同一设备、同一用户环境下的安装赠点共享。绑定本人 [API Key](https://api.talenlabs.com/api-hub/console/token) 后与官网共享账号点数。请在本机配置 `TALEN_API_KEY`，不要把密钥放进对话或仓库。
- [套餐与点数](https://api.talenlabs.com/api-hub/plans)由官网管理。客户端的模型费用由各平台单独计算。

## English

Install the general TalenLabs skill or choose an individual skill from the table. Use `npx skills add {ORG} --skill talenlabs` for the general version. Live queries send the required inputs to TalenLabs and may use plan credits. Check the estimate before running a query. Local analysis of supplied text does not use TalenLabs credits.

## 版本来源

此目录根据[主仓库的正式发行包]({LINK}/releases/tag/core-{commit[:12]})自动更新。请在[主仓库]({LINK})维护技能和共用脚本。这里提供 [MIT 许可](LICENSE)、[各技能版本与文件校验值](catalog.json)和[同步记录](https://github.com/{ORG}/actions/workflows/sync.yml)。

来源提交 [`{commit[:12]}`]({LINK}/commit/{commit}) · 客户端 SHA-256 `{core}`
"""


def generate(assets, source, target, commit):
    """Validate the entire release before changing any generated files."""
    require(re.fullmatch(r"[0-9a-f]{40}", commit), "Invalid revision")
    entries = official_skills(source)
    checks = check_assets(assets, entries)
    core = (source / "scripts/cli.mjs").read_bytes()
    license_text = (source / "LICENSE").read_bytes()
    result, items = {}, []
    for slug in sorted(entries, key=lambda k: (k != "talenlabs", k)):
        archive = slug + ".zip"
        files = read_package(assets / archive, slug)
        require(files["scripts/cli.mjs"] == core, "Shared client mismatch")
        require(files["LICENSE"] == license_text, "License mismatch")
        item = convert(files, slug)
        item["archive_sha256"] = checks[archive]
        item["files"] = {name: sha(data) for name, data in files.items()}
        items.append(item)
        result.update({f"skills/{slug}/{p}": v for p, v in files.items()})
    catalog = dict(source=UPSTREAM, commit=commit, core_sha256=sha(core), skills=items)
    result["catalog.json"] = (json.dumps(catalog, ensure_ascii=False, indent=2) + "\n").encode()
    result["README.md"] = readme(items, commit, sha(core)).encode()
    result["LICENSE"] = license_text
    previous = target / "catalog.json"
    stale = set()
    if previous.is_file():
        for skill in json.loads(previous.read_text())["skills"]:
            for name, digest in skill["files"].items():
                rel = f"skills/{skill['slug']}/{name}"
                if rel not in result:
                    require(".." not in PurePosixPath(rel).parts, "Invalid catalog path")
                    path = target / rel
                    if path.is_file():
                        require(sha(path.read_bytes()) == digest, "Modified generated file " + rel)
                        stale.add(rel)
    for rel in set(result) | stale:
        path = target / rel
        require(path.resolve() == target.resolve() / rel, "Unexpected symlink")
    for rel, data in result.items():
        path = target / rel
        path.parent.mkdir(exist_ok=True, parents=True)
        if not path.exists() or path.read_bytes() != data:
            path.write_bytes(data)
    for rel in stale:
        (target / rel).unlink()
    return catalog


def github(*args):
    return subprocess.check_output(["gh", *args], timeout=150)


def latest():
    release = json.loads(github("api", f"repos/{UPSTREAM}/releases/latest"))
    commit = release["target_commitish"]
    require(re.fullmatch(r"[0-9a-f]{40}", commit)
            and release["tag_name"] == "core-" + commit[:12]
            and not release["draft"] and not release["prerelease"], "Not a core release")
    require(all(a["state"] == "uploaded" and 0 < a["size"] <= MAX_SIZE
                and re.fullmatch(r"SHA256SUMS|[a-z0-9-]+\.zip", a["name"])
                for a in release["assets"]), "Unrecognized asset")
    return release


def sync_latest():
    release = latest()
    commit = release["target_commitish"]
    tag = release["tag_name"]
    previous = ROOT / "catalog.json"
    if previous.exists():
        prior = json.loads(previous.read_text())["commit"]
        require(re.fullmatch("[0-9a-f]{40}", prior), "Invalid prior commit")
        if prior != commit:
            diff = json.loads(github("api", f"repos/{UPSTREAM}/compare/{prior}...{commit}"))
            require(diff["status"] == "ahead", "Refusing to roll back or switch histories")
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        source, assets = work / "source", work / "assets"
        assets.mkdir()
        for f in ("tooling/build_skills.py", "scripts/cli.mjs", "LICENSE"):
            path = source / f
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(github("api", f"repos/{UPSTREAM}/contents/{f}?ref={commit}",
                                    "-H", "Accept: application/vnd.github.raw+json"))
        github("release", "download", tag, "--repo", UPSTREAM, "--dir", str(assets))
        for entry in release["assets"]:
            digest = entry.get("digest")
            if digest:
                require("sha256:" + sha((assets / entry["name"]).read_bytes()) == digest,
                        "Remote asset digest mismatch")
        require(latest()["id"] == release["id"], "Release changed during sync")
        catalog = generate(assets, source, ROOT, commit)
    print(f"Verified {len(catalog['skills'])} skills from {UPSTREAM} at {tag}")


if __name__ == "__main__":
    sync_latest()
