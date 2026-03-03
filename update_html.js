const fs = require('fs');
try {
    const htmlPath = 'd:/anti/app/fee-management/index.html';
    const b64Path = 'd:/anti/app/fee-management/logo_base64.txt';
    let html = fs.readFileSync(htmlPath, 'utf8');
    const b64 = fs.readFileSync(b64Path, 'utf8').trim();

    // Replace the logo
    html = html.replace('<img src="logo.jpg"', `<img src="${b64}"`);

    fs.writeFileSync(htmlPath, html);
    console.log("update successful");
} catch (e) {
    console.error(e);
}
