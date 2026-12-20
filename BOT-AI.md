# البوت الذكي (bot brain) — WaBot Pro

الملف ده بيشرح الجزء اللي اتضاف على البوت: الرد بالذكاء الاصطناعي، بيانات العمل، التقاط العملاء، والرد خارج المواعيد.

## فين الكود

الكود مدمج في `server-deploy.mjs` (الحزمة الجاهزة). دوّر على التعليق:

```
// src/lib/botBrain.ts
```

كل منطق البوت الذكي هناك، وأماكن التعديل التانية معلّمة بنفس الأسلوب:

- `src/routes/bot.ts` — مسارات `POST /api/bot/ai-test`، `GET /api/bot/leads`، `POST /api/bot/leads/:phone/resolve`، `GET /api/bot/brain`
- `src/routes/botSettings.ts` — الحقول الجديدة في `PUT/GET /api/bot-settings`
- `lib/db/src/schema/botSettings.ts` و `contacts.ts` — الأعمدة الجديدة
- `lib/db/src/migrate.ts` — أوامر `ALTER TABLE ... IF NOT EXISTS` اللي بتنشئ الأعمدة وقت التشغيل
- `src/lib/whatsappService.ts` → `handleIncomingMessage` — بينده `handleBotBrain` بعد الأوامر الجاهزة وأوامر العميل

## الصفحة

`/bot-settings` — صفحة عربية (RTL) بتقرأ وتكتب نفس الإعدادات. بتيجي من `bot-settings.html`، واللينك في الشريط الجانبي بيتضاف من `bot-link.js`.

## الإعدادات الجديدة (كلها في `bot_settings`)

| العمود | معناه |
|---|---|
| `ai_enabled` | تشغيل الرد الذكي |
| `ai_endpoint` | مسار الموديل (افتراضي: عامل Cloudflare بتاع ZERO، مجاني ومن غير مفتاح) |
| `ai_api_key` | مفتاح اختياري لو المسار محتاج |
| `ai_tone` | نبرة الرد |
| `business_name`, `business_description`, `services`, `prices`, `address`, `business_phone` | بيانات العمل اللي البوت بيرد منها |
| `working_hours` (`10:00-20:00`), `working_days` (`0,1,2,3,4,5,6`) | مواعيد العمل |
| `out_of_hours_enabled`, `out_of_hours_mode` (`away_only` \| `away_then_ai`), `out_of_hours_message` | الرد خارج المواعيد |
| `lead_capture_enabled`, `fallback_message`, `human_handoff_message`, `unknown_price_message` | التقاط العملاء ورسايل الاحتياط |

`contacts` زاد فيها: `is_lead`, `lead_question`, `lead_at`, `away_sent_at`.

## قواعد مهمة

- الأسعار: لو `prices` فاضي وأي عميل سأل عن سعر، البوت **مش** بيروح للموديل أصلاً — بيرد "هتأكد من السعر" ويسجّل عميل محتاج رد. لو الأسعار متسجلة، بتروح للموديل مع تعليمات إنه ميقولش أي رقم مش موجود فيها.
- الموديل واقع أو بطيء (أكتر من 12 ثانية): رد احتياطي + تسجيل عميل.
- رسالة "مقفولين" بتتبعت مرة واحدة كل 6 ساعات لكل عميل.
- حد أقصى 12 رد ذكي في الدقيقة لكل حساب.
- الأوامر الجاهزة (329 أمر) وأوامر العميل وأوامر البث والجدولة زي ما هي — البوت الذكي بيشتغل بس لما مفيش أمر مطابق.

## إعادة البناء

الحزمة الأصلية بتتبني من الريبو المصدري (`wabot-pro-source`) + شغل لوحة الأدمن اللي مش موجود في الريبو. لو اتعاد بناء `server-deploy.mjs` من المصدر، لازم يتطبق نفس التعديلات دي تاني — الكود موجود كامل في الحزمة نفسها تحت `// src/lib/botBrain.ts` ومكانش مكتوب من الصفر.
