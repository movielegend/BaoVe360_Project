# HUONG DAN CHI TIET - BAO VE 360
## Tu A-Z: Cai dat SQL Server, Backend Node.js & Chay App

---

## PHAN 1: CAI DAT SQL SERVER & SSMS 20

### Buoc 1.1: Tai SQL Server 2022 Developer
1. Truy cap: https://www.microsoft.com/en-us/sql-server/sql-server-downloads
2. Chon **SQL Server 2022 Developer** -> **Download now**
3. Chay file tai ve, chon **Custom** installation
4. Chon thanh phan:
   - Database Engine Services
   - SQL Server Replication
   - Full-Text and Semantic Extractions for Search
5. Chon **Default instance** (MSSQLSERVER) hoac dat ten instance tuy y
6. O muc Authentication mode, chon **Mixed Mode (SQL Server and Windows Authentication)**
7. Dat mat khau cho tai khoan **SA** (vi du: `YourStrong@Passw0rd`)
8. Nho ten **Server name** (vi du: `DESKTOP-ABC123\SQLEXPRESS` hoac chi `localhost`)

### Buoc 1.2: Tai SSMS 20 (SQL Server Management Studio)
1. Truy cap: https://aka.ms/ssmsfullsetup
2. Tai va cai dat **SSMS 20.x**
3. Mo SSMS 20, dang nhap:
   - Server type: Database Engine
   - Server name: `localhost` hoac ten server cua ban
   - Authentication: SQL Server Authentication
   - Login: `sa`
   - Password: mat khau da dat o buoc 1.1

### Buoc 1.3: Tao Database & Chay Script
1. Trong SSMS, nhan **New Query**
2. Copy toan bo noi dung file `backend/sql/schema.sql`
3. Paste vao cua so Query, nhan **Execute** (F5)
4. Ket qua: Database `BaoVe360` duoc tao voi day du bang va du lieu mau

**Tai khoan mau da co san:**
| Tai khoan | SĐT | Mat khau | Quyen | Ghi chu |
|-----------|-----|----------|-------|---------|
| Admin | 0909888888 | admin123 | Quan tri | Full quyen |
| NV An | 0909123456 | 123456 | Nhan vien | Cham cong duoc (trong vung) |
| NV Binh | 0909234567 | 123456 | Nhan vien | Khong cham cong duoc (ngoai vung) |
| Cam | 0909345678 | 123456 | Doi truong | He so phu cap 1.2 |

**Muc tieu (Target) da cau hinh:**
| Ma | Ten | Toa do | Ban kinh | Don gia |
|----|-----|--------|----------|---------|
| MT001 | Ngan hang TPBank | 21.419417, 105.577167 | 50m | 25.000d/h |
| MT002 | Kho bai Quan 7 | 21.322278, 105.599028 | 50m | 20.000d/h |

---

## PHAN 2: CAI DAT & CHAY BACKEND NODE.JS

### Buoc 2.1: Cai dat Node.js
1. Tai Node.js LTS tu: https://nodejs.org (khuyen dung v20.x)
2. Cai dat xong, mo Command Prompt (CMD) hoac PowerShell, go:
```bash
node -v
npm -v
```

### Buoc 2.2: Giai nen & Cai dat Backend
1. Giai nen file `BaoVe360_Project.zip`
2. Mo VS Code -> File -> Open Folder -> chon thu muc `backend`
3. Mo Terminal trong VS Code (Ctrl + `)
4. Chay lenh cai dat thu vien:
```bash
npm install express cors mssql bcryptjs jsonwebtoken multer dotenv
```

### Buoc 2.3: Cau hinh ket noi Database
Tao file `.env` trong thu muc `backend` voi noi dung:
```env
PORT=3001
JWT_SECRET=baove360-secret-key-2026

# Cau hinh SQL Server
DB_USER=sa
DB_PASSWORD=YourStrong@Passw0rd
DB_SERVER=localhost
DB_NAME=BaoVe360
```

**Luu y quan trong:**
- `DB_PASSWORD`: phai giong mat khau SA ban dat luc cai SQL Server
- `DB_SERVER`: neu dung instance ten rieng (vi du `DESKTOP-ABC123\SQLEXPRESS`), thay bang ten do

### Buoc 2.4: Chay Backend
Trong Terminal (dang o thu muc backend):
```bash
node server.js
```
Neu hien:
```
BaoVe360 Backend running on port 3001
API Base: http://localhost:3001/api
```
=> Backend da chay thanh cong!

De kiem tra API hoat dong, mo trinh duyet vao:
```
http://localhost:3001/api/auth/login
```
(Method POST can dung Postman hoac code de test)

---

## PHAN 3: CHAY APP EXPO (MOBILE)

### Buoc 3.1: Cai dat Expo CLI & Bun
```bash
npm install -g expo-cli
npm install -g bun
```

### Buoc 3.2: Cai dat thu vien App
1. Trong VS Code, mo thu muc `expo` (nam trong file giai nen)
2. Mo Terminal, dam bao dang o thu muc `expo`:
```bash
cd expo
bun install
```
Hoac dung npm:
```bash
npm install
```

### Buoc 3.3: Cau hinh ket noi API
Mo file `expo/constants/api.ts`, sua dong dau tien neu can:
```typescript
const BASE_URL = "http://localhost:3001/api";
```

**Luu y khi chay tren dien thoai that:**
- Thay `localhost` bang IP may tinh chay backend (vi du: `http://192.168.1.10:3001/api`)
- Dam bao dien thoai va may tinh cung mang WiFi

### Buoc 3.4: Chay App
Trong Terminal (thu muc expo):
```bash
npx expo start
```
Hoac:
```bash
bunx rork start -p ua5pbufg5atxadvfj8jr2 --tunnel
```

Sau do:
- Nhan **w** de chay tren trinh duyet Web
- Quet ma QR bang app **Expo Go** tren dien thoai de chay tren mobile
- Nhan **i** de chay tren iOS Simulator (can Mac)
- Nhan **a** de chay tren Android Emulator

---

## PHAN 4: KIEM THU TINH NANG

### 4.1 Dang nhap
- Dang nhap Admin: 0909888888 / admin123
- Dang nhap NV An: 0909123456 / 123456

### 4.2 Cham cong
- **NV An**: Vi tri trong vung MT001 (21.419417, 105.577167) -> Cham cong thanh cong
- **NV Binh**: Vi tri ngoai vung -> App tu choi cham cong

### 4.3 Chuc nang Admin
- Vao tab **Admin** trong app (sau khi dang nhap admin)
- Hoac mo file `admin-*.tsx` trong thu muc `expo/app/` de xem cac man hinh quan tri

### 4.4 Ban do Real-time
- Admin vao **Bản đồ** -> thay vi tri NV dang trong ca
- NV mo app -> vi tri tu dong cap nhat len server

---

## PHAN 5: CAU TRUC THU MUC QUAN TRONG

```
BaoVe360_Project/
├── backend/
│   ├── server.js              # Backend Node.js chinh
│   ├── sql/
│   │   └── schema.sql         # Script tao database
│   ├── uploads/               # Thu muc luu anh CCCD, selfie
│   └── .env                   # File cau hinh (tu tao)
│
├── expo/
│   ├── app/
│   │   ├── login.tsx          # Man hinh dang nhap
│   │   ├── register.tsx       # Dang ky (can CCCD)
│   │   ├── (tabs)/
│   │   │   ├── index.tsx      # Cham cong (trang chu)
│   │   │   ├── schedule.tsx   # Lich lam viec
│   │   │   ├── equipment.tsx  # Tu do & Cong cu
│   │   │   ├── salary.tsx     # Bang luong
│   │   │   └── profile.tsx    # Ho so ca nhan
│   │   ├── admin-*.tsx        # Cac man hinh quan tri
│   │   └── ...
│   ├── constants/api.ts       # Cau hinh API & toa do muc tieu
│   └── package.json           # Thu vien app
│
└── HUONG_DAN_CHI_TIET.md      # File nay
```

---

## PHAN 6: LOI THUONG GAP & CACH SUA

### Loi ket noi SQL Server
```
ConnectionError: Failed to connect to localhost:1433
```
**Sua:**
1. Mo **SQL Server Configuration Manager**
2. Vao **SQL Server Network Configuration** -> **Protocols for MSSQLSERVER**
3. Bat **TCP/IP** -> Enabled = Yes
4. Khoi dong lai SQL Server Service

### Loi port 3001 da duoc su dung
```bash
netstat -ano | findstr :3001
taskkill /PID <PID> /F
```

### Loi CORS khi app khong goi duoc API
Dam bao trong `server.js` co dong:
```javascript
app.use(cors());
```
Va IP trong `api.ts` dung voi IP may tinh chay backend.

---

## PHAN 7: THONG TIN HO TRO
- Backend chay tren port: **3001**
- Database name: **BaoVe360**
- Toa do muc tieu 1: **21.419417, 105.577167** (Ngan hang TPBank)
- Toa do muc tieu 2: **21.322278, 105.599028** (Kho bai)
- Ban kinh cho phep cham cong: **50 met**

---

**Chuc ban cai dat thanh cong!**
