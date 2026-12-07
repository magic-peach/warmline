# Beyond the product

Notes on what I'd do next and what building this taught me about the problem, as opposed to the code.

## What I learned

- **The address is rarely the bottleneck.** 68 of 89 founders' companies publish a team inbox. A short, specific email to `hello@` that names a real shared fact probably beats a perfect personal address with a generic note. I'd test that before spending anything on finders.
- **Shared facts are scarce and valuable.** With the demo CV (IIT Delhi, an internship at Swiggy), 11 of the 201 founders share the college and 2 the company; most users will have fewer. Ranking should make those few obvious rather than bury them under "similar sector" matches. That's why the weights favour them.
- **Models are best at wording, not at facts.** Rules find the facts, a model rephrases, and a checker holds the line. Letting a 7B model "personalise" freely produced confident sentences about things that weren't in any source.
- **"Verified" is a strong word.** Most email tools blur verified, likely and accept-all. Without port 25 I could verify nothing, and saying so plainly felt more useful than a green tick.

## Built since the first version

These were ideas in the first version of this note; they're now in the product:

- **Warm paths:** the intro finder (shared school or company, co-founders, other founders, your contacts), and "build something for them" project ideas, guarded by the checker.
- **Hiring refresh:** daily, with first-seen dates and "new role" badges.
- **Reply-aware follow-ups:** paste a reply to get a tag, a next step and an answer draft, and the follow-ups stop.
- **More sources, same standard (a first step):** two community lists used for discovery. 14 of their companies were confirmed on primary sources, and 101 were dropped with a reason each. Their addresses also gave the first measurement of the email pattern guess (11 of 11, all `first@`; a small sample).

## What I'd build next

1. **Open-source paths.** For startups with public repos, find good first issues that match the user's skills. A merged PR is a better introduction than any email.
2. **Better CV parsing without a model.** Layout-aware PDF parsing (columns, section headers by font size) would make the rules tier much stronger on modern CV templates.
3. **More sources, same standard.** Rendering JavaScript-only company sites (31 list candidates were lost to that), Startup India listings, accelerator cohorts and company engineering blogs, added only where founders and facts can be cited and the terms allow it.
4. **Founder consent.** A simple page where founders say "I'm happy to hear from students about X", with a preferred channel. That would turn cold email into an invitation.
5. **Auto-deploy on data change.** Connect the Vercel project to git, so the daily hiring refresh reaches the hosted site without a manual deploy.

## What I'd measure

- Reply rate by first-contact channel (team inbox vs personal guess), and by the strongest shared fact.
- How often users edit or remove flagged sentences, which shows how well the checker matches their judgement.
- Time from CV to first sent email. The target is under 10 minutes for 5 good drafts.
- Which coach tips people apply, and whether drafts with a "built for you" link get more replies.
- How often the reply classifier's tag is changed by hand.
