# Inbox reads fewer records

Inbox used to read automation runs, including full email bodies and activity logs, just to check for drafts. It now reads the latest email status and timestamp from the automation.

Projects enter the candidate list when a task asks a question or receives a coordinator retry. A running chat enters it when it asks a blocking question. The Inbox still checks current permissions and whether each item remains unresolved.
