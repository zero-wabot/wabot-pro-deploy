# صوت دكان · Voice Orders — WaBot Pro

**Cosmo Hacks entry.** A customer sends an Egyptian-Arabic voice note to a shop on WhatsApp; the bot transcribes it, matches it against the shop's own price list, and answers with the order and the total. Anything that is not on the list is answered with «هتأكد من صاحب المحل» instead of an invented price.

---

## المشكلة (بالعربي)

أغلب العملاء في مصر بيكتبوا بالعافية، وبيفضلوا يبعتوا **فويس نوت**. صاحب المحل الصغير بيقعد يفك الفويس، ويحسب الأسعار بنفسه، ويرد على كل عميل — وده بيضيع عليه وقت، وبينسى طلبات، ولو حد رد بالغلط على سعر بيخسر فلوس أو يزعل عميل.

صوت دكان بيحوّل الفويس نوت لطلب حقيقي: بيفهم الكلام، بيطابقه على **قايمة أسعار المحل نفسه**، بيرد بالطلب والإجمالي في ثواني، وبيبعت إشعار لصاحب المحل. وأي حاجة مش في القايمة، مبيخترعلهاش سعر — بيقول للعميل إنه هيتأكد من صاحب المحل.

## The problem (English)

Small shops in Egypt get most orders as **WhatsApp voice notes**, not typed text. Someone has to listen to each one, price it by hand, and answer — slow, error-prone, and easy to get wrong on money. A wrong price either loses the shop money or loses the customer.

Voice Orders turns a voice note into a real order: it transcribes the audio, matches what the customer said against **the shop's own product list and prices**, replies in Egyptian Arabic with the line items and the total in seconds, and notifies the owner. Anything not on the list is never given an invented price — the bot answers «هتأكد من صاحب المحل» (I'll confirm with the shop owner).

---

## المعمارية (فقرة واحدة)

Inbound WhatsApp voice notes are decrypted and downloaded from the Baileys socket (mediaKey → HKDF-SHA256 → AES-256-CBC), sent as raw audio to a small Cloudflare Worker running Workers AI `whisper-large-v3-turbo` for transcription, then parsed against the shop's `shop_products` table — first by a deterministic Arabic matcher (normalizes alef/ya/ta-marbuta, spoken numerals like «التنين» and «وتلاتة», longest-product-name-first, quantity binds to the item after it), then by the shop's existing LLM endpoint for free-form phrasing, keeping whichever result matched more items. The confirmed order is stored in `voice_orders`, answered on WhatsApp in Egyptian Arabic with line totals and the grand total, and the owner gets a notification in the dashboard (optionally a WhatsApp message to the shop's own number). Everything is configurable at `/voice-orders`: on/off, the product list and prices, what happens when the audio is unclear, the maximum voice-note length, and the transcription endpoint.

### الملفات

| Part | Where |
|---|---|
| Voice pipeline + API (`/api/voice-orders/*`) | `server-deploy.mjs` (appended module, marked `صوت دكان`) |
| WhatsApp hooks (both inbound handlers: bot session + connections manager) | `server-deploy.mjs`, `messages.upsert` |
| Dashboard page | `/voice-orders` → `voice-orders.html` |
| Transcription worker | Cloudflare Worker `wabot-stt` → https://wabot-stt.zero-wabot.workers.dev/ |
| Tables | `shop_products`, `voice_orders`, plus new `bot_settings` columns (created automatically on boot) |

### API

```
GET    /api/voice-orders/settings      GET/PUT   settings
GET    /api/voice-orders/products      POST      add one or many
PUT    /api/voice-orders/products/:id  DELETE    edit / remove
GET    /api/voice-orders/orders        POST /seed   demo product list
POST   /api/voice-orders/test          raw audio (audio/ogg, audio/mpeg…) or {"transcript": "..."}
```

`POST /test` runs the **same** pipeline the WhatsApp path runs (transcribe → match → reply → log → notify), so the demo and the real thing cannot drift apart.

---

## إيه الحقيقي وإيه اللي ديمو

**حقيقي (شغال على https://wabot-pro.onrender.com):**
- تفريغ صوت حقيقي: Workers AI whisper-large-v3-turbo بيرجع نص من ملف صوت فعلي (mp3 / ogg-opus) في حوالي ثانية.
- مطابقة حقيقية على قايمة المحل: منتجات وأسعار متخزنة في Postgres، والكميات بالحروف بتتحول لأرقام.
- رد حقيقي بالعامية فيه البنود والإجمالي، و«هتأكد من صاحب المحل» لأي حاجة مش في القايمة — من غير أي سعر مخترع.
- تسجيل كل طلب في `voice_orders` + إشعار لصاحب المحل في اللوحة.
- مسار واتساب مكتوب ومظبوط على نفس المسار اللي اتجرب (فك التشفير + التنزيل + التفريغ + الرد).

**ديمو / لسه محتاج حاجة من بره:**
- **مفيش رقم واتساب متوصل دلوقتي** (الرقم لازم يكون مخصص للمحل، مش رقم صاحب المحل الشخصي، ومحتاج مسح QR واحد). لحد ما ده يحصل، الإثبات الحقيقي بيتم من صفحة `/voice-orders` برفع فويس نوت — نفس الكود بالظبط.
- قايمة المنتجات التجريبية (كشري، بيبسي، عصير مانجو…) موجودة للعرض؛ المحل بيحط قايمته الحقيقية.
- الدفع/التحصيل وتأكيد الأوردر مع العميل مش جزء من النسخة دي — البوت بيسجل ويبلّغ، وصاحب المحل بيكمل.

**Real:** live transcription, real product/price matching, real Egyptian-Arabic reply with the total, real order log and owner notification, real WhatsApp code path.
**Demo / pending:** the WhatsApp number itself (no dedicated shop number is connected yet, so the live proof is the same pipeline driven by an uploaded voice note), the sample product list, and payment collection.

---

## ٩٠ ثانية ديمو · 90-second demo script

Setup before recording: open https://wabot-pro.onrender.com/voice-orders on a phone-width window, logged in, with the six sample products already seeded, and the shop name set in البوت الذكي.

| Time | What you say | What is on screen |
|---|---|---|
| 0:00–0:10 | «أي محل صغير في مصر بياخد طلباته فويس نوت على واتساب. حد لازم يسمع، يحسب، ويرد. ده بياخد وقت وبيتغلط.» | The `/voice-orders` page, products list visible. |
| 0:10–0:20 | «صوت دكان بياخد الفويس، يفهمه، ويطلّع منه طلب بأسعار المحل نفسه.» | Scroll to «جرّب فويس نوت من هنا». |
| 0:20–0:35 | «العميل بعت الفويس ده:» — play the voice note on screen (phone speaker) | Upload the audio file, or hold the phone showing the WhatsApp voice note. |
| 0:35–0:50 | «اتفهم في ثانية، وطابق القايمة، ورد بالإجمالي.» | Press «جرّب الطلب» → النص اللي اتسمع appears, then the reply with 2 × كشري كبير = 90, 3 × بيبسي = 45, 1 × عصير مانجو = 25, الإجمالي: 160 ج.م. |
| 0:50–1:05 | «والحاجة اللي مش في القايمة؟ مبيخترعش سعر — بيقول هتأكد من صاحب المحل.» | Point at «تورته شوكولاته: مش في القايمة، هتأكد من صاحب المحل.» |
| 1:05–1:20 | «وصاحب المحل بيوصله الطلب على طول، ويقدر يظبط القايمة والأسعار والرد من نفس اللوحة.» | Scroll to «آخر الطلبات» (the order with its transcript), then back to the products table and the on/off switch. |
| 1:20–1:30 | «صوت دكان: الفويس بقى أوردر، بالسعر الصح، من غير ما حد يسمع حاجة.» | Hold on the order reply. |

**Say these exact numbers if asked:** transcription ≈ 0.9–1.6 s per voice note; total reply time from upload to answer ≈ 3–6 s; order total is computed from the shop's own prices only.
