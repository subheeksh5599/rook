# Rook: the pitch

**Phone calls in ASL. You decide, Rook does the waiting.**

> Status: design. This describes the product being built, not a finished one. See the [live status](../README.md#live-status).

## The problem

So much of life still happens by phone: family, friends, work, school, and every office that says "please call us". AI can make calls now, but it shouldn't make a Deaf person's decisions or push them back into written English.

## How it works

Rook is for calling anyone with an ordinary phone, except emergency services. The dentist below is one example, picked because it shows a menu, a hold queue, a private question and a call back in one story. Maya is a fictional caller.

1. **She signs what she needs.** "Move my dentist appointment to next week, any afternoon."
2. **She settles the likely questions first.** Backup dates, a price limit, and what may be shared. She approves the plan.
3. **Rook calls.** It works through the menu and waits on hold with her camera off. Her phone flashes and vibrates when a person answers.
4. **She decides.** When the clinic asks something new, she sees the question in captions or sign, her choice. She signs or taps an answer, checks it, and Rook says it.
5. **She keeps the record.** The result, the confirmation number and a transcript, with each decision linked to the clip or tap that approved it.

**And when they call her back** with an earlier slot, she answers live in ASL. The clinic just uses its ordinary phone.

## What the clinic hears

When Rook calls:

> "Hi, I'm calling for Maya Lee, a Deaf patient of yours. She'd like to move her appointment. I'm her AI assistant, and she'll answer your questions herself in sign language, so there may be short pauses. I'm transcribing this call for her."

When the clinic calls her:

> "Hi, you've reached Maya Lee. She's Deaf and answers in sign language. I'm her AI assistant, and I'll speak her replies and transcribe the call. Go ahead."

Saying she is Deaf is Maya's choice. The other wording is "She'll be answering through me, so there may be short pauses." The AI and transcription notice always stays.

## Her call, her rules

- Private details, payments and new commitments need her approval.
- She checks names, numbers, dates, prices and "not" before they are spoken.
- If she doesn't answer in time, Rook says she'll follow up. It never guesses.
- A Stop button cuts off a wrong sentence.

## Questions people will ask

**Why not video relay?** A human interpreter is still better for long, fast or sensitive conversations. But calling your mum or moving an appointment shouldn't always need a third person in the call, or an interpreter sitting through hold music with you. And many countries still have no national video relay service at all.

**What if they hang up?** Some might. Rook opens with who it's calling for and why, says it's an AI assistant, and explains the pauses. It asks once more if they start to refuse. If they still refuse, Maya keeps a record of the call and can switch to relay.

**Does it work offline?** No. The Deaf caller needs internet. The other person only needs an ordinary phone.

**Does it work in every sign language?** No. Rook understands ASL only.

**Can I call someone who doesn't speak English?** Yes, in the browser. You sign in ASL. They talk in their own language. Rook handles everything in between. We have tested whole calls in Spanish. French is built, but only its translation has been checked.

## The demo

1. Maya signs her request. Rook gets through the menu and hold.
2. The clinic asks for her date of birth. Maya signs **no**, and Rook politely declines.
3. She approves Tuesday at 3.
4. The clinic calls back: "Monday at 10 just opened up." Maya answers live in ASL.
5. The viewer plays the clinic in a browser, with no phone, account or ASL needed.

## What's next

We'd like to test Rook with Deaf signers in places where ASL-based signing is used but phone access is limited, starting with Nigeria and Ghana. Recognition has not been tested on signing from either country.

***AI can already make your calls. Rook makes sure they're still yours.***
