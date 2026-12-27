# Inkout — Demo Video Script (Under 2 Minutes)

**Format:** Real screen recording of https://inkout-inky.vercel.app + captions + your own voice.  
**Target length:** ~1:45 (105 seconds).

---

### [0:00 – 0:20] Hook + Core Redaction in 20 Seconds
**On screen:** Open https://inkout-inky.vercel.app. Show the top privacy line (*"Your image is not uploaded"*). Click **Sample: Clean ID**. Watch the black ink bars roll across Aadhaar, PAN, phone, email, and UPI ID. Click **Export PNG**.
> **Voiceover:**  
> "People share screenshots and ID photos every day without hiding private details—and uploading them to a random website defeats the point. This is **Inkout**. Everything runs in your browser; your image is never uploaded. I open a fictional sample—Tesseract reads the text in your browser, then plain rules, not a language model, look for Aadhaar, PAN, phone, email and UPI details, and black bars roll over them. One click exports a flattened PNG with no layers or metadata."

### [0:20 – 0:50] "Try to break it" + "Cover these"
**On screen:** Show the **Try to break it** panel after Export PNG (`5 boxes, 30,829 pixels: 100% solid black`, `0 OCR matches remaining`). Then uncheck **PAN**, click **Export PNG** again. **Try to break it** flags `Still readable in exported PNG: PAN: ABCDE1234F` and shows **Cover these**. Click **Cover these** and show it re-export and pass (`0` remaining).
> **Voiceover:**  
> "Exporting isn't the end. **Try to break it** checks every single pixel inside the selected boxes to confirm it's solid black, then runs OCR and the detectors *again* on the exported PNG. If I uncheck PAN and export, **Try to break it** catches that `ABCDE1234F` is still readable. Clicking **Cover these** adds a box, re-exports, and re-checks."

### [0:50 – 1:25] The Dark-Mode Miss & The Fix
**On screen:** Click **Sample: Dark mode**. Expand **Raw OCR text** to show `[Pass 1]` misreading `0` as `@` (`321@9`) and `[Pass 2 (2x high-contrast)]` reading `+91 87654 32109` cleanly, with all 3 bars covered.
> **Voiceover:**  
> "Testing shaped this build. On dark-mode images, single-pass OCR misread a `0` as `@` in this phone number, leaving it unredacted—and **Try to break it** actually caught that miss on the exported PNG. So I added a second, 2x enlarged high-contrast OCR pass and tested it on four dark-mode images. It fixed the missed phone number and a split UPI ID, at a cost of about 250 to 600 milliseconds."

### [1:25 – 1:45] Honest Limits + Outro
**On screen:** Hover over the notice next to Export PNG (*"OCR can miss text. Look over the image and draw a box on anything left."*) and draw a quick manual box with **Draw box by hand**.
> **Voiceover:**  
> "Inkout never claims an image is 'safe.' OCR can still miss small, blurry, or handwritten text, and the re-check doesn't catch every miss either. Always look over the image yourself and draw a box on anything left. Built solo for the Silicon Valley Buildathon."
