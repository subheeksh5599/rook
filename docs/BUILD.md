# Build plan

The live conversation comes first, because every other part needs it. If time runs out after step 3, there is still a working product.

| Step | Ships | Accepted when |
|---|---|---|
| 1. Speed test | A signed clip goes in and speech comes out | Timings are recorded for 20 short answers |
| 2. Talk live | Maya and a browser clinic hold a conversation | Five exchanges in a row work without a restart |
| 3. Approval gate | Held details, approvals, Stop, follow-up | The planner cannot get an unapproved date of birth spoken |
| 4. Call for me | Plan, menu, hold, person detection | One errand runs from request to confirmation number |
| 5. Real phone | One call to an ordinary phone | Recorded on video from start to finish |
| 6. Judge path | Play the clinic with no setup | Someone new finishes it in two minutes |
| 7. Record | Transcript, result, linked approvals | Every approved line opens its approval |
| 8. Video | Three minutes or less | Shows only what works |

## Day-one checks

The idea changes if these fail:

1. **Short answers.** Do 18 of 20 clips (yes, no, a day, a time, "please repeat") come back with the right meaning?
2. **Speed.** Is the clinic hearing the answer within about 3 seconds of the end of signing?
3. **Phone audio.** Does speech recognition read phone-quality audio well enough to follow a question?
4. **Blank camera.** Can a session start with no camera and add it later?
5. **Session limits and cost.** How many at once, and what does ten minutes on hold use?

If 1 or 2 fails, large tap answers become the main way to reply during a call, and signing is used for the request and longer replies.

## What only a person can do

- Find a fluent Deaf ASL signer to try it, with their consent before filming.
- Add the API key to the local environment.
- Approve any spending on a phone line.

## Cut first if time is short

1. Weak-connection mode
2. The second attempt when a clinic starts to refuse
3. Saved approval clips (keep the text record)

The approval gate, the AI notice and the browser clinic are never cut.
