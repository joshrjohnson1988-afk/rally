# Rally on your iPhone

This is the check Josh can do himself. Each step says what you should see. If something else happens, stop and tell your assistant. Do not type the Gemini key into the phone.

The site and the worker are the same address: `https://rally-staging.joshrjohnson.workers.dev`. There is no separate capture worker. The passphrase is the one saved as `ACCESS_PASSPHRASE` on that worker. The Worker URL in Settings is already filled in with that address.

Cloudflare Access (Zero Trust, free for a small team) is the other way to keep the site private: put Access in front of `rally-staging` and turn `APP_GATE` off. Staging ships with `APP_GATE=1`, which is the lock screen. Sign out all devices also ends those gate cookies.

## Setup

1. Enter the household passphrase on the lock screen.
2. Open the staging site in Safari if you are not there already.
3. Share → Add to Home Screen. Open Rally from the icon, not from the Safari tab.
4. Settings → AI Capture. The Worker URL is already `https://rally-staging.joshrjohnson.workers.dev`. Type the household passphrase. Tap Connect.
5. You should see “Connected for 12 hours.” The key never appears on this screen.

## Food photo

1. Capture → Camera or Library. Take or choose a plate of food.
2. Agree the first time. You should see “Reading it,” then a check screen with a kcal total, protein, carbs, and fat.
3. The photo should show the whole frame. Tap it to see it large.
4. Tap a food row. A sheet opens. Change the quantity. The kcal total should change with it. Close the sheet.
5. Tap Confirm and log. A “Logged” toast appears with Undo.

## Nutrition label

1. Capture a photo of a nutrition label.
2. The calories should match the printed number, labeled as extracted, not a guess.
3. Confirm only if the number matches the label.

## Scale screenshot

1. Capture a smart-scale screenshot.
2. The date on the screen should be the date printed in the picture, labeled “From screenshot.”
3. Weight and the other numbers that were on the scale should all be listed. A missing number must not turn into 0.
4. If the date is in the future, Confirm and log stays disabled until you tap Keep or Use today.

## Apple Fitness screenshot

1. Capture the Fitness steps screen.
2. You should see one date note, not two.
3. If steps were already logged that day, the row should say it replaces that number.

## A typed note

1. Capture → Text. Type “I ate three scrambled eggs and then walked for 30 minutes.”
2. You should see an egg row and a walk row. If the walk has no minutes, you can still save the eggs. The button says “Save ready records.”

## Quantity

1. On the egg row, open the sheet and set the quantity to 2.
2. The line should show 2 servings times the per-serving calories. It must not double a number that was already the total for all the eggs.

## Duplicate

1. Send the same food photo again.
2. You should see a note that this image matches one you already sent. Nothing is saved until you confirm.

## Undo

1. After a save, tap Undo on the toast.
2. The food, workout, steps, or weigh-in you just added should be gone. An older weigh-in should still be there.

## Offline

1. Turn on airplane mode.
2. Open Capture. You should be told AI needs internet.
3. Use Manual food or drink and log a meal. It should save on the phone.

## Backup

1. On the old phone, Settings → Export. AirDrop or save the file.
2. On the new phone, before you create a profile, choose Restore from backup. Read the counts. Tap Restore.
3. You should see “Restored:” with each count matching, including photos, before Rally opens.
4. Open Rally and spot-check a meal, a weigh-in, and a photo.
