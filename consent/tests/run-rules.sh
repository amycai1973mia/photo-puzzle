#!/usr/bin/env bash
# 在 Firestore 模拟器里跑规则测试（只连本机，不碰线上；需要 Java —— 本机用 tools/jdk-*-jre）
set -e
cd "$(dirname "$0")"
JAVA_DIR=$(ls -d /workspace/photo-puzzle-consent/tools/jdk-*-jre 2>/dev/null | head -1)
[ -n "$JAVA_DIR" ] && export PATH="$JAVA_DIR/bin:$PATH"
cp ../../firebase/firestore.rules.consent-draft ./_rules_under_test.rules   # firebase-tools 要求规则文件在工程目录内（副本已 gitignore）
cat > firebase.emulator.json <<J
{"firestore":{"rules":"_rules_under_test.rules"},"emulators":{"firestore":{"host":"127.0.0.1","port":8181},"ui":{"enabled":false}}}
J
./node_modules/.bin/firebase emulators:exec --config firebase.emulator.json --project demo-consent-test --only firestore "node rules.test.mjs"
