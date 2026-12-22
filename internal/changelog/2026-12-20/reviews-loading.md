# Faster Reviews

Reviews shows each repository as it loads and reuses the list title while the summary arrives. Hovering a pull request fetches only the overview. The Code viewer and its workers load on first use, with the diff request running in parallel.

GitHub list requests select only row fields, retain the 300-item cap and fall back to REST. Deployment status requests start as soon as their deployments arrive.
