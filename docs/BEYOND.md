# Beyond the product

Notes on what I'd do next and what building this taught me about the problem, as opposed to the code.

## What I learned

- **The address is rarely the bottleneck.** 68 of 89 founders' companies publish a team inbox. A short, specific email to `hello@` that names a real shared fact probably beats a perfect personal address with a generic note. I'd test that before spending anything on finders.
- **Shared facts are scarce and valuable.** With the demo CV (IIT Delhi, an internship at Swiggy), 11 of the 170 founders share the college and 2 the company; most users will have fewer. Ranking should make those few obvious rather than bury them under "similar sector" matches. That's why the weights favour them.
- **Models are best at wording, not at facts.** Rules find the facts, a model rephrases, and a checker holds the line. Letting a 7B model "personalise" freely produced confident sentences about things that weren't in any source.
- **"Verified" is a strong word.** Most email tools blur verified, likely and accept-all. Without port 25 I could verify nothing, and saying so plainly felt more useful than a green tick.

## What I'd build next

1. **Warm paths before cold email.** Show the routes in: an alumni group, an open-source repo the startup maintains where a good first issue would earn a real introduction, a talk the founder gave. A contribution is a better first message than any email.
2. **Weekly hiring refresh.** Re-check careers pages on a schedule (same politeness rules) and move watchlist companies up the day they post an engineering role.
3. **Reply-aware follow-ups.** Let the user paste a reply and have the tracker suggest the next step (send a portfolio link, propose times), still drawn only from facts.
4. **Better CV parsing without a model.** Layout-aware PDF parsing (columns, section headers by font size) would make the rules tier much stronger on modern CV templates.
5. **More sources, same standard.** Startup India listings, accelerator cohorts and company engineering blogs, added only where founders and facts can be cited and the terms allow it.
6. **Founder consent.** A simple page where founders say "I'm happy to hear from students about X", with a preferred channel. That would turn cold email into an invitation.

## What I'd measure

- Reply rate by first-contact channel (team inbox vs personal guess), and by the strongest shared fact.
- How often users edit or remove flagged sentences, which shows how well the checker matches their judgement.
- Time from CV to first sent email. The target is under 10 minutes for 5 good drafts.
