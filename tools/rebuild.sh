#!/bin/bash
# 重建全站类比推理数据（新题入库后跑这一条即可，常识对照表会自动更新）
cd "$(dirname "$0")/.." || exit 1
python3 tools/build_graph.py && python3 tools/acc.py && python3 tools/tiku_add.py && python3 tools/cs.py
