// Vibewear order emails. Paste this into script.google.com (signed in as the store's Gmail).
const SECRET = 'CHANGE-ME';                    // make up a long password; put the same one in Render
const SEND_TO = 'kolade443@gmail.com';         // the inbox that receives orders and appointments

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    if (SECRET === 'CHANGE-ME' || data.secret !== SECRET) return reply({ ok: false, error: 'Wrong password' });
    MailApp.sendEmail({ to: SEND_TO, subject: data.subject, body: data.text, name: 'Vibewear', ...(data.html ? { htmlBody: data.html } : {}), ...(data.replyTo ? { replyTo: data.replyTo } : {}) });
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Run this once from the editor to give permission and send yourself a test email.
function testEmail() {
  MailApp.sendEmail(SEND_TO, 'Vibewear test', 'Order emails are working.');
}
