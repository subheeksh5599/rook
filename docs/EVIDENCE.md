# Evidence

Sources were checked on 29 December 2026. The ITU, Slator, Nigeria and Ghana, FCC ruling and Twilio entries were read as search extracts, not full pages, so re-read them before quoting.

## The problem

| Claim | Source | Note |
|---|---|---|
| Some businesses refuse relay calls | [National Association of the Deaf](https://nad.org/knowledge-hub/message-to-businesses-dont-hang-up/) | It reports a growing number of complaints. The page is undated and discusses events up to 2009 |
| US video relay must answer 80% of calls within 120 seconds, and run 24 hours a day | [FCC](https://www.fcc.gov/consumers/guides/video-relay-services) | So we do not claim relay is slow to answer |
| Fewer than 20 countries offered equivalent relay services in 2019 | [ITU, WSIS Forum 2019](https://itu.int/net4/wsis/forum/2019/Agenda/ViewSession/171) | Older figure |
| Video relay was found in 25 of 30 European countries in 2026 | [Slator on the EUD and EFHOH report](https://slator.com/europe-sign-language-relay-services-uneven/) | Some services are limited in scope |
| Deaf schools in Nigeria and Ghana adopted ASL, now mixed with local signs | [Asonye and Edward](https://openoregon.pressbooks.pub/ghanaiandeaf/chapter/chapter-3-deaf-education-and-signed-language-situation-in-ghana-and-nigeria-six-decades-after-andrew-foster/) | We have not confirmed relay access in either country |

## The platform

| Claim | Source | Note |
|---|---|---|
| One real-time session can use recognition, speech to text and the avatar | [Sign-Speak real-time guide](https://docs.sign-speak.com/guides/realtime.md) | Not tested by us |
| Joining a session takes a few seconds | Same guide | Another developer's notes report 7.5 to 22 seconds on one day |
| Median time to final text is 1.91 seconds with `iris.5.glance` | Vendor figure, read second-hand | Day-one check |
| Text to speech returns MP3 in two voices | [Sign-Speak speech guide](https://docs.sign-speak.com/guides/speech.md) | |

## The call

| Claim | Source | Note |
|---|---|---|
| A pause of half a second too long can sound like a dropped call | [Google Research](https://research.google/blog/how-google-duplex-evolved-to-also-call-businesses-for-you-in-gemini/) | Why a fixed line is spoken at once |
| US rules treat AI voices as artificial voices | [FCC ruling, 2024](https://www.fcc.gov/document/fcc-confirms-tcpa-applies-ai-technologies-generate-human-voices) | Needs legal review before public use |
| The phone trial lists 75 voice minutes | [Twilio](https://www.twilio.com/docs/usage/trials) | |
| Trial accounts can only call verified numbers | [Twilio](https://www.twilio.com/docs/api/errors/21219) | |

## What we do not claim

- That SignDial is the first tool to turn signing into a phone call. Earlier prototypes exist.
- That the call record proves discrimination. The rule about accepting relay calls covers relay services, and SignDial is not one.
- Any hold time figure. We have no source for one.
- That a Deaf signer has tested it. Nobody has yet.
