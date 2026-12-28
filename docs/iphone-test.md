# Try SikLo on a real iPhone, free, from Windows

Apple only lets an iPhone open apps signed by an Apple account. GitHub makes the app
unsigned, and a free Windows tool called Sideloadly signs it with yours.

**Know first**

- The app stops opening **after 7 days**. Repeat step 3 to renew it.
- Sideloadly is not made by Apple, and it asks for your Apple account password. It says
  the password goes only to Apple. A spare Apple account is the safer choice.
- Use made-up records. This is a test app.
- You need iOS 16 or later and a cable.

## 1. Get the app

On GitHub, open **Actions**, **iPhone test app**, and the latest green run. Download
`siklo-iphone` at the bottom and unzip it to get `SikLo.ipa`. To make a new one, press
**Run workflow** on the same page.

## 2. Set up the computer (once)

1. Install iTunes and iCloud **from Apple's website**. If you have the Microsoft Store
   versions, uninstall those first, because Sideloadly can't use them.
2. Install Sideloadly from [sideloadly.io](https://sideloadly.io).

## 3. Put SikLo on the iPhone

1. Connect the iPhone by cable, unlock it and tap **Trust**.
2. Open Sideloadly and drag `SikLo.ipa` into it.
3. Choose your iPhone, type your Apple account email and press **Start**. Enter the
   password, and the code Apple sends you.

## 4. Let it open (once)

1. On the iPhone: **Settings, General, VPN & Device Management**, tap your Apple
   account email, then **Trust**.
2. **Settings, Privacy & Security, Developer Mode**, turn it on. The iPhone restarts.

## 5. What to try

- [ ] Add a period, close SikLo fully, and open it again. The record is still there.
- [ ] Profile, **App lock**: set a code and turn on Face ID or Touch ID. Close SikLo and
      open it with your face or finger, then again with the code.
- [ ] Turn on airplane mode and ask Ask SikLo a question.
- [ ] Profile, **Back up records**: save the file in Files.
- [ ] Delete your records in SikLo, then **Restore a backup** with that file.

## Renewing without losing records

Install over the app that is already there, with the **same Apple account**. Don't delete
SikLo from the iPhone first, because that deletes its records. Make a backup before you
renew, to be safe.
