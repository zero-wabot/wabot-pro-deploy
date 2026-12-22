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

## ديمو ٢:٣٠ دقيقة · 2.5-minute demo script

Cosmo Hacks asks for a **2–3 minute** demo video (the earlier 90-second cut was too short for their rules). Target 2:30. State the division at the start ("High School" or "College/University") — the rules make a video without it ineligible.

| Time | Voice-over (Arabic) | What is on screen |
|---|---|---|
| 0:00–0:12 | «أي محل صغير في مصر بياخد طلباته فويس نوت على واتساب: العميل بيتكلم، وحد لازم يسمع ويحسب ويرد.» | Title card: صوت دكان — طلبات واتساب بالفويس. |
| 0:12–0:28 | «وده بياخد وقت، وبيتغلط. لو السعر غلط المحل بيخسر، ولو الرد اتأخر العميل بيروح لمحل تاني.» | The problem, over a plain WhatsApp-style chat mock or the dashboard. |
| 0:28–0:42 | «صوت دكان بيعمل الشغل ده جوه WaBot Pro: بيسمع الفويس، يفهمه، ويطلّع منه أوردر بأسعار المحل نفسه.» | /voice-orders page, product list visible. |
| 0:42–1:00 | «صاحب المحل بيكتب قايمته وأسعاره مرة واحدة من اللوحة، ويقدر يوقف الخدمة أو يظبطها في أي وقت.» | Scroll the products table, then the on/off switch and the unclear-audio setting. |
| 1:00–1:15 | «العميل بعت الفويس ده:» (play the voice note) | Upload the voice note in «جرّب فويس نوت», press «جرّب الطلب». |
| 1:15–1:40 | «اتفرّغ في ثانية، واتطابق على القايمة، والرد جه بالبنود والإجمالي.» | النص اللي اتسمع + the reply: 2 × كشري كبير = 90، 3 × بيبسي = 45، 1 × عصير مانجو = 25، الإجمالي 160 ج.م. |
| 1:40–1:58 | «والحاجة اللي مش في القايمة؟ مبيخترعش سعر — بيقول هتأكد من صاحب المحل.» | Point at «تورته شوكولاته: مش في القايمة، هتأكد من صاحب المحل». |
| 1:58–2:12 | «وكل طلب بيتسجل، وصاحب المحل بيوصله إشعار على طول.» | آخر الطلبات with the stored order and its transcript. |
| 2:12–2:25 | «اللي شغال فعلاً: التفريغ، المطابقة، الرد بالإجمالي، التسجيل، والإشعار. اللي لسه محتاج رقم: واتساب متوصل على رقم مخصص للمحل.» | Back to the order reply. Say what is real and what is demo honestly. |
| 2:25–2:30 | «صوت دكان: الفويس بقى أوردر، بالسعر الصح.» | Closing card with the live URL. |

**Numbers to say if asked:** transcription 0.9–1.6 s per voice note on a good day; upload-to-answer about 3–6 s; totals come only from the shop's own prices. Record at 1280×720 or 1080p, Arabic voice-over, and keep the phone/app legible.
