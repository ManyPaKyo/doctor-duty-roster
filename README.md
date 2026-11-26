# Consult ENT · เลิงนกทา

ชื่อ repository ที่แนะนำ: `consult-ent-duty-roster`

เว็บแอปจัดตารางเวร Consult ENT รายเดือน รองรับภาษาไทย ใช้ได้บนคอมพิวเตอร์และมือถือ ติดตั้งเป็น PWA ได้ และเก็บตารางไว้ในอุปกรณ์เพื่อเปิดดูออฟไลน์ได้

## ความสามารถ

- จัดเวรเช้า บ่าย และดึก พร้อมหมายเหตุและวันหยุด
- จัดการรายชื่อแพทย์และเรตค่าเวร
- นำเข้า/ส่งออกข้อมูลกับ Google Sheets ผ่าน Google Apps Script
- ส่งออกตารางเป็น Excel หรือรูปภาพ
- ติดตั้งเป็นแอปบนอุปกรณ์ที่รองรับ และแคชหน้าเว็บสำหรับใช้งานออฟไลน์

## เริ่มใช้งานในเครื่อง

ต้องติดตั้ง Node.js รุ่น LTS ก่อน จากนั้นรัน:

```bash
npm install
npm run dev
```

มี build สองแบบ: สาธารณะจะไม่มี URL เริ่มต้น ส่วนตัวจะใส่ URL ของคุณให้อัตโนมัติ ผู้ใช้ยังเปลี่ยน URL ในหน้าตั้งค่าได้ โดยค่าที่กรอกจะบันทึกไว้ใน LocalStorage ของเบราว์เซอร์นั้น

สำหรับ build ส่วนตัว ให้สร้างไฟล์ `.env.personal.local` (ไฟล์นี้ถูก ignore ไม่ขึ้น GitHub):

```text
VITE_GAS_URL=https://script.google.com/macros/s/DEPLOYMENT_ID/exec
```

คำสั่ง build:

```bash
npm run build:public
npm run build:personal
```

`npm run build` ใช้ค่าเริ่มต้นแบบสาธารณะเสมอ แม้มี URL อยู่ในไฟล์ส่วนตัว

## นำขึ้น GitHub และเผยแพร่

1. สร้าง repository ชื่อ `consult-ent-duty-roster` บน GitHub และ push โปรเจ็กต์ขึ้นไป ไฟล์ `.env.personal.local` ถูก ignore ไม่ถูกอัปโหลด
2. เชื่อม repository กับ Vercel สำหรับเว็บสาธารณะ ตั้ง Build Command เป็น `npm run build:public` และ Output Directory เป็น `dist` ไม่ต้องกำหนด `VITE_GAS_URL`
3. หากต้องการเว็บส่วนตัวด้วย ให้สร้าง Vercel Project อีกอันจาก repository เดียวกัน ตั้ง Build Command เป็น `npm run build:personal` เพิ่ม `VITE_GAS_URL` เป็น Environment Variable ของโปรเจ็กต์ส่วนตัว แล้ว Deploy
4. จำกัดการเข้าถึงเว็บส่วนตัวด้วยระบบป้องกันของ Vercel หรืออย่าเผยแพร่ลิงก์ เพราะ URL จะถูกรวมไว้ในไฟล์แอปและผู้ที่เปิดเว็บได้อาจตรวจพบ
5. บนเว็บสาธารณะ ผู้ใช้แต่ละคนเปิดตั้งค่าและใส่ URL Apps Script ของตนเอง URL ถูกเก็บในเบราว์เซอร์นั้น

GitHub Pages ก็ใช้ได้ แต่ต้องตั้ง Vite `base` ให้ตรงกับชื่อ repository และตั้ง workflow ให้ build โฟลเดอร์ `dist` ก่อน หาก deploy ไว้ใต้เส้นทางย่อย ตัวอย่างเช่น `https://ชื่อผู้ใช้.github.io/ชื่อ-repository/` ค่า base ต้องตรงกับ `/ชื่อ-repository/` ส่วน Vercel ใช้ `vercel.json` ที่มีอยู่เพื่อรองรับ SPA route

### ข้อควรทราบเกี่ยวกับ URL ของ Sheet

URL ใน `VITE_GAS_URL` จะถูกฝังไว้ในไฟล์ JavaScript ที่ build แล้ว จึงไม่ใช่ secret และผู้ใช้เว็บนั้นอาจตรวจพบได้ ตั้งค่านี้เฉพาะ build ส่วนตัวที่จำกัดผู้เข้าถึงเท่านั้น ส่วน build สาธารณะบังคับล้าง URL เริ่มต้น ผู้ใช้ทั่วไปที่กรอก URL ในหน้าตั้งค่าจะต้องกรอกใหม่เมื่อเปลี่ยนอุปกรณ์

## เชื่อมต่อ Google Sheets

Apps Script backend อยู่ใน [gas/Code.gs](gas/Code.gs) และคู่มือการ deploy อยู่ใน [gas/README.md](gas/README.md) ให้ผูกสคริปต์กับ Sheet ที่ต้องการ หรือกำหนด Script Property `SPREADSHEET_ID` แล้ว Deploy เป็น Web App ที่ URL ลงท้ายด้วย `/exec` หากแก้โค้ด Apps Script ต้องอัปเดต deployment ให้ใช้เวอร์ชันใหม่ URL เดิมใช้ต่อได้เมื่อแก้ deployment เดิม

แอปเรียกอ่านข้อมูลด้วย `GET ?month=<เดือน 0-11>&year=<พ.ศ.>` และส่งข้อมูลด้วย `POST` รูปแบบ JSON เป็น `text/plain` Apps Script รองรับ JSONP สำหรับอ่านข้ามโดเมน

## ติดตั้ง PWA

เผยแพร่แอปผ่าน HTTPS ก่อน แล้วเปิด URL ด้วยเบราว์เซอร์ที่รองรับ เมื่อเบราว์เซอร์แจ้งว่าติดตั้งได้ จะมีปุ่มติดตั้งปรากฏบนแถบด้านบน หรือใช้เมนู **ติดตั้งแอป / Add to Home Screen** ของเบราว์เซอร์ บน iPhone/iPad ให้เปิดด้วย Safari แล้วเลือก **แชร์ → เพิ่มไปยังหน้าจอโฮม** การติดตั้งและ service worker ใช้ไม่ได้จากการเปิดไฟล์ในเครื่องโดยตรง

ไอคอนและ manifest อยู่ใน `public/favicon.svg`, `public/pwa.svg` และการตั้งค่า PWA อยู่ใน `vite.config.ts` service worker จะถูกสร้างตอน build

## ข้อมูลและออฟไลน์

ตาราง แพทย์ เรตค่าเวร และการตั้งค่าบางอย่างเก็บใน LocalStorage ของเบราว์เซอร์ ข้อมูลบนอุปกรณ์ไม่ได้ซิงก์อัตโนมัติกับอุปกรณ์อื่น ใช้ปุ่มดึง/บันทึก Sheet เพื่อซิงก์ข้อมูล วันหยุดดึงจาก Nager.Date และเก็บ cache เมื่อออฟไลน์จะใช้วันหยุดประจำที่เป็นข้อมูลสำรอง

## Build

```bash
npm run build
npm run preview
```

`npm run build` สร้างเวอร์ชันสาธารณะ ใช้ `npm run build:personal` สำหรับเวอร์ชันส่วนตัว
