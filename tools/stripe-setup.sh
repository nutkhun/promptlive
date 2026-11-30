#!/bin/bash
# Connect PromptLive to Stripe (live or test mode). Run in Terminal on the Mac, from the project folder:
#   bash tools/stripe-setup.sh
# It asks for the Stripe secret key (hidden), checks the account, creates the webhook endpoint in Stripe,
# and saves STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET as Cloudflare Worker secrets.
# Nothing secret is printed or written to disk.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/Users/storywork/.local/node-v22.12.0-darwin-arm64/bin:$PATH"
SITE="https://promptlive.getworkdone.space"
HOOK="$SITE/api/stripe/webhook"

stripe() { # stripe METHOD PATH [curl args...]: the key goes in a header read from stdin, not on the command line
  local method="$1" path="$2"; shift 2
  printf 'header = "Authorization: Bearer %s"\n' "$KEY" | curl -s -K - -X "$method" "${STRIPE_API:-https://api.stripe.com/v1}/$path" "$@"
}
field() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }

echo "วาง Stripe Secret key แล้วกด Enter (ตัวอักษรจะไม่แสดงบนจอ)"
echo "  รับเงินจริง: sk_live_... หรือ rk_live_...   ทดสอบ: sk_test_... หรือ rk_test_..."
read -rs KEY
echo
KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"
# pasted twice by accident: keep one copy
HALF=$(( ${#KEY} / 2 ))
if [ $(( ${#KEY} % 2 )) -eq 0 ] && [ "${KEY:0:$HALF}" = "${KEY:$HALF}" ]; then KEY="${KEY:0:$HALF}"; echo "ℹ️  วางคีย์ซ้ำ 2 ครั้ง ใช้ครั้งเดียวให้แล้ว"; fi
case "$KEY" in
  sk_live_*|rk_live_*) MODE="LIVE (รับเงินจริง)" ;;
  sk_test_*|rk_test_*) MODE="TEST (ทดสอบ)" ;;
  mk_*|pk_*) echo "❌ นี่คือ ID หรือ Publishable key ไม่ใช่ Secret key ต้องเป็นคีย์ที่ขึ้นต้นด้วย sk_live_ หรือ rk_live_"; exit 1 ;;
  *) echo "❌ คีย์ต้องขึ้นต้นด้วย sk_live_ / rk_live_ (หรือ sk_test_ / rk_test_)"; exit 1 ;;
esac

ACCT="$(stripe GET account)"
if echo "$ACCT" | field '"error" in d' | grep -q True; then
  case "$KEY" in
    rk_*) echo "ℹ️  คีย์แบบจำกัดสิทธิ์อ่านข้อมูลบัญชีไม่ได้ ข้ามการตรวจบัญชี"; ACCT='{"charges_enabled": true, "id": "(คีย์แบบจำกัดสิทธิ์)", "country": "-"}' ;;
    *) echo "❌ คีย์ใช้ไม่ได้: $(echo "$ACCT" | field 'd["error"].get("message","")')"; exit 1 ;;
  esac
fi
echo "บัญชี Stripe: $(echo "$ACCT" | field '(d.get("settings",{}).get("dashboard",{}).get("display_name") or d.get("business_profile",{}).get("name") or d.get("id"))') · ประเทศ $(echo "$ACCT" | field 'd.get("country")') · โหมด $MODE"
if [ "$(echo "$ACCT" | field 'd.get("charges_enabled")')" != "True" ]; then
  echo "⚠️  บัญชีนี้ยังรับเงินไม่ได้ (Stripe ยังไม่เปิดใช้งาน) ทำขั้นตอนยืนยันตัวตน/ธุรกิจใน Stripe Dashboard ให้เสร็จก่อน"
  echo "   ตั้งค่าต่อได้ แต่การจ่ายเงินจะยังไม่ผ่านจนกว่าบัญชีจะเปิดใช้งาน"
fi

# One webhook endpoint for this site: replace an older one (its signing secret cannot be read again).
OLD="$(stripe GET 'webhook_endpoints?limit=100' | python3 -c "import sys,json; print(' '.join(e['id'] for e in json.load(sys.stdin).get('data',[]) if e.get('url')=='$HOOK'))")"
for id in $OLD; do stripe DELETE "webhook_endpoints/$id" >/dev/null && echo "ลบ webhook เก่า $id"; done
RESP="$(stripe POST webhook_endpoints \
  -d url="$HOOK" \
  -d 'enabled_events[]=checkout.session.completed' \
  -d 'enabled_events[]=checkout.session.async_payment_succeeded' \
  -d 'enabled_events[]=checkout.session.expired' \
  -d description="PromptLive credits")"
WHSEC="$(echo "$RESP" | field 'd.get("secret","")')"
if [ -z "$WHSEC" ]; then
  echo "❌ สร้าง webhook ไม่สำเร็จ: $(echo "$RESP" | field 'd.get("error",{}).get("message","")')"
  case "$KEY" in rk_*) echo "   คีย์แบบจำกัดสิทธิ์ต้องมีสิทธิ์ Webhook Endpoints: Write และ Checkout Sessions: Write";; esac
  exit 1
fi
# the app creates Checkout Sessions with this key: make sure it is allowed to
TEST="$(stripe GET 'checkout/sessions?limit=1')"
if echo "$TEST" | field '"error" in d' | grep -q True; then
  echo "❌ คีย์นี้สร้างรายการชำระเงินไม่ได้: $(echo "$TEST" | field 'd["error"].get("message","")')"
  echo "   ต้องมีสิทธิ์ Checkout Sessions: Write"; exit 1
fi
echo "✅ สร้าง webhook แล้ว: $HOOK"

printf '%s' "$KEY" | npx wrangler secret put STRIPE_SECRET_KEY >/dev/null
printf '%s' "$WHSEC" | npx wrangler secret put STRIPE_WEBHOOK_SECRET >/dev/null
unset KEY WHSEC
echo "✅ บันทึก STRIPE_SECRET_KEY และ STRIPE_WEBHOOK_SECRET ใน Cloudflare แล้ว · โหมด $MODE"
echo "ลองเติมเครดิตในแอปได้เลย: $SITE"
