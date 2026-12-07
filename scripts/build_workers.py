#!/usr/bin/env python3
"""生成可部署嘅 Cloudflare Worker 檔：
  dist/mjfan-web-worker.js    — web 前台（嵌入 app/src/main/assets/index.html）
  dist/mjfan-admin-worker.js  — web 後台（嵌入 store/admin.html）
用 curl multipart PUT 部署（metadata 淨 main_module＋compatibility_date，冇 binding）。
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DIST.mkdir(exist_ok=True)

# {html} 係唯一 placeholder；其餘大括號照寫
TEMPLATE = """// 自動生成（scripts/build_workers.py）——唔好直接改呢個檔
const HTML = PLACEHOLDER_HTML;
export default {
  fetch(req) {
    const url = new URL(req.url);
    if (url.pathname !== "/" && url.pathname !== "/index.html")
      return new Response("not found", { status: 404 });
    return new Response(HTML, {
      headers: { "content-type": "text/html;charset=utf-8",
                 "cache-control": "public, max-age=300",
                 "x-frame-options": "DENY" },
    });
  },
};
"""

def build(html_path, out_path):
    html = (ROOT / html_path).read_text(encoding="utf-8")
    out = TEMPLATE.replace("PLACEHOLDER_HTML", json.dumps(html), 1)
    (DIST / out_path).write_text(out, encoding="utf-8")
    print(f"{out_path}: {len(out)} bytes")

build("app/src/main/assets/index.html", "mjfan-web-worker.js")
build("store/admin.html", "mjfan-admin-worker.js")
