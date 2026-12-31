# Evidence

Sources were checked on 29 and 31 December 2026. The ITU, Slator, Nigeria and Ghana, FCC ruling and Twilio entries were read as search extracts, not full pages, so re-read them before quoting.

## The problem

| Claim | Source | Note |
|---|---|---|
| About 1 million deaf and hard-of-hearing US adults use sign language, 0.1 to 0.2 million of whom call themselves deaf | [Mitchell and Young, Journal of Deaf Studies and Deaf Education](https://doi.org/10.1093/deafed/enac031) | From 2010 to 2018 health surveys. It counts sign language in general, not only ASL, and does not measure fluency |
| Deaf callers got a new doctor or dentist appointment 49.1% of the time, and hearing callers 64.4% | [Schniedewind and others, JAMA Network Open, 2021](https://jamanetwork.com/journals/jamanetworkopen/fullarticle/2775364) | Test calls to 329 Idaho clinics in 2018. Deaf callers used video relay and also asked for an interpreter at the visit. 80 of their 328 requests (24%) failed for a reason linked to the interpreter: refused, never confirmed, or no appointment offered. That is 48% of their failed requests, and Rook would not solve it |
| US clinics must provide an interpreter when one is needed to communicate effectively | [ADA.gov](https://www.ada.gov/resources/effective-communication/) | Another aid can be enough in some cases, and there are limited exceptions |
| Those deaf callers reported being hung up on frequently | Same study | Reported by the callers, not counted |
| Some businesses refuse relay calls | [National Association of the Deaf](https://nad.org/knowledge-hub/message-to-businesses-dont-hang-up/) | It reports a growing number of complaints. The page is undated and discusses events up to 2009 |
| US video relay must answer 80% of calls within 120 seconds, and run 24 hours a day | [FCC](https://www.fcc.gov/consumers/guides/video-relay-services) | We say only that the rest can take longer. This is the rule, not a measured wait. That the caller stays on through menus and hold is our reading of how relay works, not a figure from this page |
| Fewer than 20 countries offered equivalent relay services in 2019 | [ITU, WSIS Forum 2019](https://itu.int/net4/wsis/forum/2019/Agenda/ViewSession/171) | Older figure |
| Video relay was found in 25 of 30 European countries in 2026 | [Slator on the EUD and EFHOH report](https://slator.com/europe-sign-language-relay-services-uneven/) | Some services are limited in scope |
| Deaf schools in Nigeria and Ghana adopted ASL, now mixed with local signs | [Asonye and Edward](https://openoregon.pressbooks.pub/ghanaiandeaf/chapter/chapter-3-deaf-education-and-signed-language-situation-in-ghana-and-nigeria-six-decades-after-andrew-foster/) | We have not confirmed relay access in either country |

## The platform

| Claim | Source | Note |
|---|---|---|
| One real-time session can use recognition, speech to text and the avatar | [Sign-Speak real-time guide](https://docs.sign-speak.com/guides/realtime.md) | Used in every live Rook call |
| Joining a session takes a few seconds | Same guide | Another developer's notes report 7.5 to 22 seconds on one day |
| Median time to final text is 1.91 seconds with `iris.5.glance` | Vendor figure, read second-hand | Our own timings are in the [README](../README.md#speed) |
| Text to speech returns MP3 in two voices | [Sign-Speak speech guide](https://docs.sign-speak.com/guides/speech.md) | |

## The call

| Claim | Source | Note |
|---|---|---|
| A pause of half a second too long can sound like a dropped call | [Google Research](https://research.google/blog/how-google-duplex-evolved-to-also-call-businesses-for-you-in-gemini/) | Why a fixed line is spoken at once |
| US rules treat AI voices as artificial voices | [FCC ruling, 2024](https://www.fcc.gov/document/fcc-confirms-tcpa-applies-ai-technologies-generate-human-voices) | Needs legal review before public use |
| The phone trial lists 75 voice minutes | [Twilio](https://www.twilio.com/docs/usage/trials) | |
| Trial accounts can only call verified numbers | [Twilio](https://www.twilio.com/docs/api/errors/21219) | |

## Our own signing check

In two checks we played clips signed by a Sign-Speak avatar to `iris.5.glance`: every clip in the app, plus alternatives we were choosing between. Earlier trials while building are not counted. A reading counts only if the full meaning came through, so a lost "dentist" or "goodbye" is a miss. We judged this by hand.

| Phrase | Full meaning kept |
|---|---|
| I need to move my dentist appointment to next week, in the afternoon. | 2 of 4 |
| Yes, please book that for me. | 2 of 4 |
| No, that does not work for me. | 4 of 4 |
| No, I will not share that. | 4 of 4 |
| Yes, I can come on Tuesday afternoon. | 4 of 4 |
| Yes, I can come on Monday morning. | 4 of 4 |
| I can not come on Monday. | 4 of 4 |
| Do you have a later appointment? | 3 of 4 |
| Please repeat the question. | 4 of 4 |
| How much will the appointment cost? | 4 of 4 |
| My insurance is still the same. | 4 of 4 |
| Thank you for your help, goodbye. | 3 of 4 |
| Hello, I want to talk with you for a minute. | 9 of 9 |
| Yes, I will come on Sunday. | 4 of 4 |
| Sorry, I am busy on Sunday. | 2 of 4 |
| I am very busy at work this week. | 4 of 4 |
| I love you. See you soon. | 1 of 4 |
| I am happy to talk with you. | 5 of 5 |
| I am fine. How are you? (no longer used) | 3 of 4 |
| I am doing well. How are you? (not used) | 3 of 5 |
| I am good, thank you. How are you? (not used) | 0 of 5 |
| Hi, I want to talk with you. (not used) | 5 of 5 |
| Hi Mom, I want to talk with you. (not used) | 1 of 5 |
| Hi Mom, how are you? (not used) | 0 of 5 |
| Mom, it's me. How are you? (not used) | 0 of 5 |
| Hi Mum, I wanted to say hello. (no longer used) | 0 of 3 |
| **Phrases now in the app** | **67 of 78 (86%)** |
| **Everything in both checks** | **79 of 115 (69%)** |

## What we do not claim

- That Rook is the first tool to turn signing into a phone call. Earlier prototypes exist.
- That the call record proves discrimination. The rule about accepting relay calls covers relay services, and Rook is not one.
- Any hold time figure. We have no source for one.
