// Vibewear order emails. Paste this into script.google.com (signed in as the store's Gmail).
const SECRET = 'CHANGE-ME';                    // make up a long password; put the same one in Render
// Who receives orders, unpaid alerts and appointments. Separate addresses with commas.
const SEND_TO = 'vibewear12@gmail.com,kolade443@gmail.com'; // brand, developer

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    if (SECRET === 'CHANGE-ME' || data.secret !== SECRET) return reply({ ok: false, error: 'Wrong password' });
    // No "to" means it is for the store. "to" is a single customer's address.
    const to = data.to ? String(data.to).trim() : SEND_TO;
    if (data.to && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) return reply({ ok: false, error: 'Bad customer address' });
    MailApp.sendEmail({ to: to, subject: data.subject, body: data.text, name: 'Vibewear', ...(data.html ? { htmlBody: data.html } : {}), ...(data.replyTo ? { replyTo: data.replyTo } : {}) });
    return reply({ ok: true, to: to });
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
