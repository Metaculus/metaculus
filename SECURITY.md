# Security Policy

This policy covers metaculus.com and the code in this repository. It applies to people, automated scanners, and AI agents alike.

## Reporting a vulnerability

Open a private report on GitHub: https://github.com/Metaculus/metaculus/security/advisories/new

This is the only channel we accept, so that every report is tracked in one place. We don't review security reports sent by email or any other way, and they are not eligible for the bounty.

GitHub limits how many reports we can receive in a day. If it blocks yours, try again the next day. We invite trusted reporters ourselves. Please don't ask for this by email or in an issue.

Do not report security problems in public issues, pull requests, discussions, or comments.

Include in your report:

- The affected URL, endpoint, or file.
- Steps to reproduce, with a proof of concept we can run.
- The commit you tested, and the output you saw when you ran the proof of concept.
- The impact: what an attacker could read, change, or control.
- Whether you tested against our live systems, the IP addresses you tested from, and what data, if any, you accessed.

We make one of two decisions on each report:

- **Accepted:** we confirm that it is a new, valid vulnerability. The report stays open until the fix is live. Accepting a report does not guarantee a bounty.
- **Declined:** it is invalid, [informational](#bug-bounty), a duplicate of an issue we already track, or its impact is too small for a bounty. We close the report, even if we still plan to fix the problem.

A report is invalid if the problem it describes is not real or is out of scope.

Limits on reports:

- Until we accept a report from you, please keep at most two reports waiting for our decision, starting with your most serious findings. Once we accept or decline one, you can send another.
- If you send more while two are waiting, we may close them without reviewing them, and they are not eligible for the bounty.
- After three invalid reports, we may stop reviewing your reports. Reports that we decline for any other reason do not count as invalid.
- Use one GitHub account. If we conclude that you used several accounts to get around these limits, none of those reports are eligible for the bounty.

## What to expect

- We aim to send you an initial assessment within 15 business days.
- We let you know when the issue is fixed, and we credit you if you want.

## Rules of engagement

- Reproduce locally. The code is open source, so almost everything can be tested on a local setup (see [Setup](README.md#setup)).
- Ask us in a private GitHub report before you reproduce anything against any system we run, including metaculus.com.
- If we agree that you can test against a live system, use only accounts you own, access the least data you need, and stop as soon as you have confirmed the issue. Do not change or delete data, keep access, or move to other systems.
- Do not use exposed credentials, tokens, or data to access our systems. Report the exposure to us instead.
- Do not run denial-of-service attacks, load tests, or high-volume automated scans against our live systems. Do not use spam, social engineering, or physical attacks.
- Reports from automated tools or AI agents must include a reproduction that you have verified. We close unverified scanner or LLM output without a working proof of concept.
- If you use automated tools or AI agents, keep their full logs until we close your report: every request they sent, with timestamps and the IP addresses it came from, and the agent transcripts. Share them with us when we ask. If your testing reached any of our live systems, attach them to your report.
- Keep the details private until we confirm that a fix is live, even if we declined or closed your report. Coordinate the disclosure timing with us.

## Scope

In scope:

- metaculus.com and www.metaculus.com
- The code in this repository

Out of scope, unless you show a concrete impact on Metaculus users or data:

- Missing security headers or cookie flags
- Clickjacking on pages that have no sensitive actions
- Self-XSS
- Email configuration (SPF, DKIM, DMARC)
- Missing rate limits
- Race conditions that only exceed a limit or leave a count, score, or status out of date (we treat these as ordinary bugs)
- Bugs that only make something slow or unavailable, without exposing data or giving control (we treat these as ordinary bugs)
- Version numbers, banners, or error pages that contain no sensitive data
- Outdated dependencies without a working exploit against Metaculus
- Vulnerabilities in third-party services that we use (report these to the vendor)
- Default or placeholder secrets in the code that apply only when a setting is missing (our deployments set their own)
- Attacks that need access to our infrastructure first, such as our database, cache, servers, or credentials
- Attacks that need a user's password, session, API key, or device to be compromised first
- Actions that need Metaculus staff access, such as the Django admin (project and community admin roles are still in scope)
- Features that work as designed for the people who are allowed to use them

## Bug bounty

We classify each vulnerability on two axes.

How hard it is to exploit:

We classify a vulnerability as **hard to exploit** unless it meets every one of these conditions. If it meets all of them, it is **easy to exploit**.

- It works with no account, or with a regular account that anyone can create.
- It needs no action from another user, such as opening a link.
- It needs no elevated access and no information that is not public. Sequential IDs and other values that can be guessed count as public.
- It works reliably in a few requests. It needs no precise timing, brute force, or high request volume.
- It works on its own, without being chained to another bug.

If a report does not clearly meet every condition, we classify it as hard to exploit. We make the final decision on classification.

Examples:

- Easy: the user `admin` with password `admin` can access the admin panel.
- Hard: a crafted link posts a comment in a user's name, but only if that user opens it while logged in.
- Hard: two requests that arrive within a few milliseconds of each other let a user read a private post.

How broad its scope is:

We judge scope by the effect on metaculus.com as we run it, not only by what the code would allow in theory. We make the final decision on scope too.

- **Informational:** it is a real weakness, but it has a negligible effect on privacy or security. It reveals no private content, no personal data that isn't already public, and gives no control.
  - Examples: you can learn that a record exists, or who created it, but not what it says; you can see titles or metadata but not the content they describe; a sort order hints at a value without revealing it.
- **Limited in scope:** it has only small effects on privacy or security.
  - Example: you can see the private first and last names of all users who have created tournaments.
- **Broad in scope:** it affects most users and leaks large amounts of information, or gives the attacker a lot of control.
  - Example: you can inspect the HTML of user profile pages and see each user's password in plain text.

Maximum payouts:

| | Limited in scope | Broad in scope |
|---|---|---|
| **Hard to exploit** | $100 | $200 |
| **Easy to exploit** | $200 | $1000 |

- The amounts in the table are maximums. We may pay less when the real impact is small, and we make the final decision on the amount.
- Informational reports receive no bounty. We still fix them where it makes sense, and we credit you if you want.
- A vulnerability with little or no impact on metaculus.com as we run it may receive a lower payout or no bounty. Examples: it needs a role, permission, or setting that no account on metaculus.com has, it is in code that metaculus.com doesn't use, it only affects a user's own content and staff can undo it, or the victim has to follow several steps in a specific order. We still fix it where it makes sense, credit you if you want, and tell you why.
- The first reporter receives the bounty. If we receive multiple reports within a few minutes of each other, we split it.
- We do not pay for a vulnerability that we already knew about from our own work before your report arrived, even if we have not fixed it yet. In that case we tell you the date we recorded it.
- Reports that share a root cause count as one vulnerability, even if they reach it through different endpoints or steps. One fix closes them all, so we pay one bounty, to the first report of that root cause.
- Making the vulnerability public before we confirm a fix cancels the bounty.
- Reports that break the rules of engagement are not eligible.
