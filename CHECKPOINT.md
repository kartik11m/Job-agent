# Job Agent Companion Checkpoint

**Date** 2026-12-18
**Extension** 2.4.11
**Branch** `main`

## Resume here

- Fill this form supports saved answers, conservative wording matches, embedded forms with permission, selected custom dropdowns, and editable AI drafts. It flags remaining fields for review.
- The Form answers tab supports search, add, edit, delete, and **Suggest answer** in both the add and edit forms. Choose Short, Medium, or Detailed for open-ended drafts. **Use draft** copies the preview into the editor. **Save answer** or **Save changes** stores it for the active Chrome account.
- The local practice form is at http://localhost:3000/form-assist-test.html. The AI answer endpoint streams progress during slow generation. The deployed timeout fix and the Form answers Add/Edit draft previews passed tests with simulated AI responses. Live AI generation remains unverified.
- To resume testing, reload the extension, open **Form answers → Add answer**, enter a question, then click **Suggest answer**. Review the preview and confirm it enters the editor only after **Use draft**.

- Internshala Auto-Pilot saves unconfirmed submissions to Pending for manual review after the confirmation timeout, even if Internshala has returned to search results. The queue advances, and Applied requires positive confirmation.
- Retry uses the popup's selected tab. For a queue paused on the earlier unconfirmed-submission message, Retry moves past that job after saving it to Pending. Other retries can reopen the saved listing and verify its identity before working on the form.
- Pending has date and search filters. **Move to Skipped** moves the matching records after confirmation within the active Job Agent account.
- Syntax and diff checks passed for 2.3.97. Live verification is pending. Reload Job Agent in Chrome Extensions, refresh Internshala, then use **Retry Current Application** to resume the paused queue. Check that an unconfirmed job appears once in Pending and the next queued listing opens.

## Google Jobs in Find Jobs

- Google Jobs searches by role and location with the server-side SerpApi key. **Load More** uses the next page token. A shared cap allows 250 requests per UTC month.
- PostgreSQL saves deduplicated listings per account. The saved list supports keyword and application-status filters, cross-page selection, bulk removal, and bulk marking as applied. Removing a saved listing preserves its tracker entry.
- **Undo applied** returns a listing to Not yet applied. An untouched tracker row created by that action is removed along with its submission event. Older, shared, or edited tracker rows are retained.
- The API and web updates are deployed locally. Database checks covered pagination, account isolation, tracker actions, and saved-list filters.

## Recruiting contact finder

- [Find Jobs](http://localhost:3000/jobs) checks imported job descriptions, supported live job boards, and Tavily public-web results for published recruiting addresses. Results include the source and an excerpt. **Save to CRM** links the chosen contact to its job.
- The local Tavily key is configured and live search was verified. On an empty first pass, local Ollama can refine the second search. General company inboxes are labeled separately. The live AI-assisted test completed with no published address for its sample listing.
- Cold-email drafts append the candidate profile's saved phone, GitHub, and LinkedIn plus the Job Agent account email. The signature is editable before sending.

## Outreach and profile wizard

- Gmail accepted one self-test email with the selected PDF résumé. Local mailbox credentials stay in the ignored `.env`.
- Recruiter CRM can prefill a cold email. The app records a linked send and advances eligible contacts to Contacted after SMTP acceptance. A simulated delivery test covered success, failure, and contacts already marked Replied.
- The profile wizard renews a rejected access token, retries the original request once, and keeps the experience form populated when sign-in is required. The API signing key now survives container restarts.
- Outreach supports both a specific role and an openings inquiry. Draft context includes saved experience descriptions, the selected résumé, and optional job requirements. The fallback uses a saved accomplishment when available. Generate a preview to review the wording before sending.

## Analytics and Chrome inbox

The local web and API containers were rebuilt and deployed. Analytics links a Chrome Pending job in [Analytics](http://localhost:3000/analytics) to its exact record in the embedded Chrome inbox. The inbox opens the matching card and focuses its summary so the saved questions are immediately accessible.

To verify in the active Chrome profile, reload the current Job Agent version at `chrome://extensions`, refresh Analytics, select a populated Chrome Pending point, then click a job title. Confirm the expanded inbox card matches the selected job and shows its existing questions. If the job has left Pending, the inbox should explain that and still show the rest of the list.

## Implemented and verified

- Analytics offers 3-, 6-, and 12-month status history plus a daily line chart for the selected month. Both charts use India Standard Time. Points and monthly count cells open dated job lists, which can be searched by role or company.
- Migration `0011` was applied to the local database. It backfilled 198 saved submission dates and records new tracker status changes in the application transaction. Older changes without a saved date are absent. A rolled-back database check confirmed status recording and suppression of repeated saves of the same status.
- Chrome Pending in Analytics is a snapshot of jobs still in the extension inbox, grouped by their saved entry dates. It is separate from the web tracker’s Pending approval status.
- Tracked Analytics rows link to the exact application by UUID. The focused tracker view includes **Save status** and the existing interview controls. Three live Analytics rows were checked against their tracker records without editing them.
- Local checks covered exact Chrome Pending row selection, focus, missing records, and preservation of IDs through URL encoding. The dashboard bundle and route checks passed. The active Chrome profile has not yet been reloaded and verified end to end.

## Code entry points

- Analytics charts and job links in `apps/web/app/analytics/page.tsx`.
- Focused tracker and embedded inbox in `apps/web/app/applications/page.tsx` and `apps/web/components/ExtensionInbox.tsx`.
- Tracker status history and dated records in `apps/api/migrations/versions/0011_application_status_history.py` and `apps/api/app/api/analytics.py`.
- Pending export and inbox selection in `apps/extension/background.js`, `apps/extension/web-dashboard.js`, and `apps/extension/dashboard.js`.

---

## Earlier checkpoint archive

### Job Agent Companion Checkpoint (2026-12-11)

**Checkpoint date:** 2026-12-11
**Extension version at checkpoint:** 2.3.73

**Checkpoint status:** v2.3.73 recognizes Instahyre's already-applied company-site preview and checks pagination after skipping that job. Local checks passed. Live verification is pending.

## Current state

- Auto-Pilot reaches a Wellfound job and fills the company-interest response with text tailored to the visible company and role. The latest screenshot shows the CloakHQ response in the CloakHQ application form, rather than the earlier Parsewave text being reused.
- In the checkpoint screenshot, the first application panel showed an **Apply** button; the user reported that continuing opens a follow-up **Send application** form that Auto-Pilot did not process reliably.
- Auto-Pilot was stopped by the user while that state was visible. Submission of that listing was not confirmed.

## Next checkpoint task

Handle Wellfound's second-stage **Send application** form after the initial application form is filled. Detect the follow-up form, inspect and fill any required fields without overwriting the company-specific answer, submit only when the form is valid, and wait for clear Wellfound confirmation before marking the job applied or advancing. If required information is missing or submission cannot be confirmed, leave the form open and pause for review instead of treating it as submitted.

## Follow-up implementation

Version 2.3.34 recognizes the transition from the first **Apply** action to a follow-up **Send application** action, prioritizes that active stage when both panels remain mounted, re-enters the normal fill/required-question flow for the second form, and still requires explicit Wellfound submission evidence before advancing.

Version 2.3.35 recognizes Wellfound's distinctive post-submit video-introduction prompt as submission confirmation. This addresses the observed state where the prompt was open but Auto-Pilot remained in its confirmation wait and then paused. JavaScript syntax and diff checks passed; reload the extension and refresh the Wellfound tab to validate the full run.

## Resume context

Start from the existing Wellfound flow in `apps/extension/content.js` and `apps/extension/background.js`. Preserve the company/job identity checks and the guard that prevents stale listing data or answers from another company from being used. The screenshot is evidence of the current UI state, not proof that an application was sent.

## Greenhouse implementation (2026-12-01)

Version 2.3.36 adds Greenhouse job-board scanning and direct job links, job/company detail extraction, hosted Apply handling, scoped application-form autofill, company-interest answer drafting, required custom-question and resume-upload detection, and Greenhouse-specific submit/confirmation waits. Missing required answers or resume files are routed to Pending. JavaScript syntax and diff checks passed. The live flow still needs validation on a Greenhouse-hosted posting.

Version 2.3.37 extends Greenhouse job ID parsing to MyGreenhouse candidate search routes (`/jobs/{company}/{id}`), extracts each card title from its heading, and derives the company from the route. This addresses the screenshot where valid MyGreenhouse search results were reported as “No job cards found.” Reload the extension and rescan the search results to validate; application submission was not tested.

Version 2.3.38 handles MyGreenhouse's in-page job detail overlay, where the URL remains on the search route. After selecting a result, Auto-Pilot retains that result's job ID and locates the matching visible overlay by its title and Apply action. The overlay must be identified before the flow can continue. Reload the extension and retry from MyGreenhouse search results; application submission remains unverified.

Version 2.3.39 extracts MyGreenhouse result titles from the first meaningful card line when cards lack semantic heading elements. It filters out the logo initial, work mode, posting date, salary, and location metadata, so the selected listing identity can match the detail overlay title.

Version 2.3.40 allows Retry Current Application to reopen a saved Greenhouse or MyGreenhouse job URL. The retry host allowlist omitted `greenhouse.io`, causing a valid saved MyGreenhouse URL to be reported as unavailable. The retry flow can now navigate back to that job and resume its application.

Version 2.3.41 broadens Greenhouse submit detection to enabled native submit controls, the supported Apply/Submit labels inside the application container, and the form's validated `requestSubmit()` path when the host omits a visible button label. It still checks required fields before submitting.

Version 2.3.42 makes Retry re-run the normal fill and required-question flow when a Greenhouse form is already open. Verified profile values are filled again, while unanswered custom fields move to Pending before another submit attempt.

Version 2.3.43 recognizes MyGreenhouse's matching `Applied · Just now` card with its `View application` action as submission confirmation. It closes that success overlay before advancing, and Retry performs the same completion check so it won't look for another Apply button on a success screen.

Version 2.3.44 checkpoints the working Greenhouse apply-and-advance flow and fixes Pending question capture for MyGreenhouse application forms. Required-question detection is scoped to the active application, includes custom comboboxes, textboxes, radio and checkbox groups, and refreshes the Pending question list repeatedly while the matching application tab stays open. Answers saved to retry one job are kept with that job; reusable answers are learned for the platform and matching questions, excluding compensation, sensitive, consent, legal, and referral-source questions. Verified profile data fills matching fields, while custom questions can be drafted with Suggest answer for review. Browser validation is still needed against a live form with custom dropdowns and longer question sets.

Version 2.3.45 detects Internshala listings whose only application CTA is **Apply with PRO** (or which show the PRO unlock notice) and records them as skipped with a reason instead of pausing on “No visible Apply button.” The same check is used during retry. Syntax and diff checks passed; live Internshala validation is pending.

Version 2.3.46 lets Greenhouse Auto-Pilot resume directly into an already-open application form during the detail-wait phase. It verifies that the MyGreenhouse selected job ID matches the queued job before filling, checks for an existing submission, and pauses for review if the open form's identity differs or cannot be confirmed. This addresses detail-title detection failing when the user has scrolled down to the form. Live validation is pending.

Version 2.3.47 checks the open form against the queued job before filling and can open the next listing directly when the previous form stays open.

Version 2.3.48 recognizes MyGreenhouse's **Your application is in** receipt on the matching job page. Confirmation records the application and advances the queue. **Retry Current Application** also checks for the receipt before interacting with form controls.

Version 2.3.49 fills GitHub links only for questions asking for GitHub. LinkedIn and portfolio fields use their respective profile values. The same GitHub restriction applies when reusing saved answers. JavaScript syntax and diff checks passed. Live validation of URL fields and queue advancement remains pending.

Version 2.3.50 expands the primary resume context used by **Suggest answer**. **Approve & Apply** saves the reviewed answers and reopens the pending application. When reuse is enabled, eligible approved answers can fill matching questions on the same platform. During troubleshooting, the running API was switched from Gemini, which returned HTTP 503, to local Ollama. The setting change was confirmed, and live draft generation remained unverified.

Version 2.3.51 reads available options from Greenhouse dropdowns and shows them in Pending. Autofill selects a matching option on the application form. If choices are unavailable, the dashboard directs the applicant to the Greenhouse form. Privacy acknowledgments require the applicant's own response. JavaScript syntax and diff checks passed.

Version 2.3.52 adds **Load Greenhouse choices** to Pending cards. The dashboard reuses or opens a tab for the matching application, reads its available options, and adds them to the card for review before **Approve & Apply**. JavaScript syntax and diff checks passed.

## Instahyre checkpoint

Version 2.3.62 ignores hidden fields in the job preview when deciding whether Apply can proceed. It checks Instahyre confirmation before moving on to the next listing and keeps unresolved applications in Pending. The user confirmed the workflow works and reported that refreshing between jobs can change the active results view.

Version 2.3.63 removes the reload after a confirmed inline application. Auto-Pilot verifies the original search filters before opening the next job. If Instahyre switches to Recommended, Auto-Pilot tries to restore Search Results and pauses if it cannot verify the original search. Local search-view and JavaScript syntax checks passed.

Version 2.3.68 advances through Instahyre Search Results after clicking Apply. It tracks those clicks as unverified submissions and skips previously tracked jobs. The reported stall occurred on a results URL with `offset=30`.

Version 2.3.70 can read the page number from an explicit Instahyre search URL even when an open preview hides pagination. Local recovery checks passed. The live run reported a post-reload page 2 recovery error.

Version 2.3.71 can use Next to return to the saved Instahyre results page after a reload resets pagination. Local page-reset checks passed. The user reported a stuck preview on a Search Results URL without an offset or page parameter.

Version 2.3.72 adds recovery for a stuck preview on the unnumbered Search Results URL. Version 2.3.73 recognizes the **Applied via company site** preview, skips the already-applied job, and checks for more results after closing the preview. The local regression check passed.
