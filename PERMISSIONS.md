# Role and permission matrix

Permissions apply at the server, scoped to the account's school. “Linked” means a verified guardian has an active school-approved link. “Assigned” means a counselor has an active assignment and an active account.

| Capability | Administrator, web | Counselor, web and mobile | Parent, web and mobile |
| --- | --- | --- | --- |
| Active student counts and audit history | School-wide | — | — |
| Create, edit or archive a student | Yes | — | — |
| Search and open student records | School-wide | Assigned students | Linked students |
| Invite, approve or disable accounts | Yes | — | — |
| Link guardians and assign counselors | Yes | — | — |
| View sessions | School-wide | Own sessions with assigned students | Linked students |
| Schedule, edit or cancel sessions | Yes | — | — |
| Manage categories and templates | Yes | School-wide | — |
| View and edit goals | School-wide | Assigned students | — |
| Log progress and publish a guardian summary | — | Assigned students | — |
| Read shared progress summaries | Yes | Assigned students | Linked students |
| Send activities | — | Assigned students | — |
| Read activities and reply | — | In own student conversations | Linked students, in visible conversations |
| Send daily updates with text and permitted files | — | Receive in own student conversations | Linked students |
| View conversation messages and private attachments | — | Own student conversations | Own messages and shared counselor messages for linked students |
| Create draft and publish crisis plan versions | — | Assigned students | — |
| Read the published crisis plan | — | Assigned students | Linked students, latest published version |
| Set urgent instructions, school time and daily questions | Yes | — | — |

The installable mobile page and native projects use mobile-scoped API sessions. The server rejects mobile administrator sign-in and administration requests made with mobile credentials. A normal browser can show the responsive web administrator portal. Ending a link revokes future API requests even when a user retains a prior URL. Files already downloaded to a device remain under the recipient’s control.
