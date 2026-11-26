# Doctor Duty Roster

เว็บแอปสำหรับจัดตารางเวรแพทย์รายเดือน ใช้งานได้บนมือถือและคอมพิวเตอร์ รองรับ Google Sheets และติดตั้งเป็นแอป PWA

## เริ่มใช้งาน

ต้องมี Node.js รุ่น LTS

```bash
npm install
npm run dev
```

## Google Sheets

เชื่อมต่อ Apps Script Web App ได้จากเมนูตั้งค่าในแอป แต่ละคนสามารถใช้ Sheet ของตัวเองได้ ดูโค้ดและขั้นตอนติดตั้งที่ [gas/README.md](gas/README.md)

ค่าที่กรอกในแอปจะบันทึกในเบราว์เซอร์นั้น หากเปลี่ยนอุปกรณ์ให้กรอก URL อีกครั้ง

## เวอร์ชันสาธารณะและส่วนตัว

- สาธารณะ: `npm run build:public` — ไม่มี URL Sheet ตั้งต้น ผู้ใช้เชื่อมต่อ Sheet ของตัวเอง
- ส่วนตัว: สร้างไฟล์ `.env.personal.local` ใส่ `VITE_GAS_URL` แล้วรัน `npm run build:personal`

ไฟล์ `.env.personal.local` ไม่ถูกรวมใน Git ส่วน URL ที่ใส่ใน build ส่วนตัวจะมองเห็นได้จากตัวแอป ควรจำกัดผู้เข้าถึง

เผยแพร่ผ่าน Vercel ได้โดยใช้โฟลเดอร์ `dist` เป็น output; ใช้ Build Command ให้ตรงกับเวอร์ชันที่ต้องการ และเปิดผ่าน HTTPS เพื่อรองรับการติดตั้ง PWA
