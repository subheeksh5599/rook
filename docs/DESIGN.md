# Design

This is the design. The [README](../README.md#live-status) lists what is built. Anything marked **day-one check** is an assumption to test before relying on it.

## Parts

| Part | Job |
|---|---|
| Caller app | Sign, read or watch the other side, approve, stop |
| Clinic page | Lets anyone play the clinic from a browser |
| Call server | Owns the call state, the approval gate and the record |
| Phone bridge | Carries audio to and from an ordinary phone |
| Sign-Speak session | Reads signing, transcribes the clinic, renders the avatar |
| Planner | Turns the request into a plan and suggests the next line |

## Call states

| State | What Maya sees | Moves on when |
|---|---|---|
| Plan | Her request and the likely questions | She approves |
| Calling | "Calling" | The line is answered |
| Menu | The options and the key pressed | A person or hold music is heard |
| On hold | A timer, camera off | A person speaks |
| Live | Captions, sign, or both | The clinic asks something |
| Your turn | The question, a countdown, large answers | She answers, or time runs out |
| Speaking | The line being said, with Stop | The line ends |
| Done | Result and record | |

Two other endings: **Refused** (they won't continue) and **Follow up** (she didn't answer in time).

Returned calls start at **Live**.

## The approval gate

Every line Rook speaks is one of three kinds:

| Kind | Example | Rule |
|---|---|---|
| Fixed | "One moment, I'm checking with her." | From a short written list |
| Approved | "Tuesday at 3 works." | Points to an approval |
| Live | An ordinary signed sentence | Spoken straight away unless it holds a checked detail |

**Checked details** are names, numbers, dates, times, prices and negation. A line that contains one is held until Maya confirms it.

The planner can suggest lines but cannot send them to the voice. Only the gate can. If a line contains a detail that did not come from Maya, her approved plan or the clinic, the gate refuses it.

Date of birth, payment details and account numbers always need approval during the call, unless she allowed that exact item in the plan.

## Speed

| Step | Target |
|---|---|
| Clinic stops talking to Rook saying something | Under 1 second |
| Maya finishes signing to the clinic hearing it | About 3 seconds |
| Clinic's question to Maya's answer being spoken | Under 15 seconds |
| Wait before the polite follow-up | 45 seconds |

These are targets. None has been measured.

How we plan to reach them:

1. Open the Sign-Speak session while on hold, not after a person answers.
2. Say a fixed line at once, then ask Maya.
3. Shorten the question for display: "Tuesday 3 PM. OK?" The full sentence stays in the captions.
4. Use clear start and stop for each answer instead of continuous recognition.
5. Show interim text while she signs, and speak only the final text.
6. Prepare the voice for the likely answers in advance.
7. Always stop recognition and wait for the final text before hanging up.

## One Sign-Speak session per call

One real-time session can carry sign recognition, speech recognition and the avatar together. The clinic's audio goes in on the audio track and Maya's camera on the video track.

- **Day-one check:** a blank video track can be swapped for the camera when it is her turn, so the camera stays off on hold.
- **Day-one check:** audio from the phone bridge is transcribed well at phone quality.
- **Day-one check:** how much a session costs while on hold.
- **Day-one check:** how many live sessions the account allows. Two is the figure we have seen. Extra visitors get a queue and a recorded run.

## Accessibility

- First use asks how she wants the other side shown: captions, sign, voice, or any mix. Nothing is preselected.
- Every state has text and an icon. Nothing depends on sound.
- Large Yes, No and Other time buttons sit beside signing.
- On a weak connection the avatar turns off, and captions and buttons stay.
- Works by keyboard, respects reduced motion, and captions can be resized.

## Browser clinic

Anyone can play the clinic by speaking or typing. Maya's side uses signed clips made with the Sign-Speak avatar, labelled as generated. Each clip is read by IRIS live.

Fixed clips can't answer every question, so Maya's side can also type a reply. A typed reply is labelled as typed.

## Safety

| Risk | Answer |
|---|---|
| A visitor uses the demo to call strangers | The public demo can only reach our own clinic line |
| Emergency calls | Not supported, and the app says so before a call |
| The clinic talks the AI into sharing something | The gate checks every line, whatever the planner suggests |
| Recognition gets a sentence wrong | Checked details are confirmed, and Stop is always visible |
| The API key leaks | Keys stay on the server. Browsers get one-use session secrets |
| The clinic doesn't know it is an AI | The opening line always says so |

AI voices count as artificial voices under US calling rules, so real calls outside the demo need a legal review first.

## Data

- Video goes to Sign-Speak for recognition. Rook does not store it unless Maya keeps an approval clip.
- The record stays on her device by default and can be deleted.
- Testers see Sign-Speak's terms before they are filmed.
