<div dir="rtl">

# Smart Sources Hybrid - خطوات النشر من الآيفون

كل الملفات في المستوى الرئيسي (بدون مجلدات) عشان الرفع من الآيفون.

## 1) GitHub
فك الضغط من تطبيق Files، ثم في الـ repo: ‏Add file > Upload files، حدد كل الملفات، ثم Commit changes.

## 2) Supabase
1. supabase.com > New project (الخطة Free) واحفظ باسورد قاعدة البيانات.
2. SQL Editor > New query > الصق محتوى `schema.sql` كله > Run. المتوقع: Success.
3. من Settings > API Keys انسخ **Secret key** (يبدأ بـ `sb_secret_`). ولو مش موجود اعمل Create new API keys.
4. انسخ Project URL (شكله `https://xxxx.supabase.co`).

## 3) Cloudflare
1. dash.cloudflare.com > Workers & Pages > Create > Import a repository، واربط GitHub واختار الـ repo.
2. اسم المشروع لازم يكون `smart-sources-hybrid`. اترك Build command فاضي، وDeploy command: ‏`npx wrangler deploy`
3. بعد النشر: Settings > Variables and Secrets > Add، النوع **Secret**:
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
   - `ADMIN_TOKEN` : باسورد طويل عشوائي (16 حرف على الأقل، من مولد كلمات السر في الآيفون)
4. اضغط Deploy لحفظ التغييرات.

**لا تكتب أي مفتاح داخل ملفات GitHub.**

## 4) التجربة
1. افتح `https://smart-sources-hybrid.<اسمك>.workers.dev/health` والمتوقع `"ok":true`.
2. افتح الرابط الرئيسي وادخل بـ ADMIN_TOKEN.
3. على كل مصدر مفعل: "اختبار" ثم "تحديث الآن".
4. "مفتاح جديد" لتطبيق Hearth.
5. استنى 20 دقيقة وشوف "آخر التحديثات". التحديث التلقائي يعمل حسب موعد كل مصدر (العملات كل 6 ساعات).

</div>
