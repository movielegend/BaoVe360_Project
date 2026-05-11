
const bcrypt = require('bcryptjs');

// Mật khẩu mẫu
const password = 'admin123';
// Hash trong database
const hashFromDB = '$2a$10$N9qo8uLOickgx2ZMRZoMy.Mqr5J5O4hQ4WzK1FqyL7WZ8T1YvG1K2';

// Kiểm tra
bcrypt.compare(password, hashFromDB, (err, result) => {
  console.log('Kết quả so sánh:', result);
  if (result) {
    console.log('Mật khẩu đúng!');
  } else {
    console.log('Mật khẩu sai!');
    // Tạo hash mới để test
    bcrypt.hash(password, 10, (err, newHash) => {
      console.log('Hash mới cho "admin123":', newHash);
    });
  }
});

