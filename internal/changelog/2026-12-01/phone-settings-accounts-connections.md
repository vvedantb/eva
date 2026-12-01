# Phone Settings: Accounts and Connections

- Accounts: your coding-agent accounts with provider, credential count and last use, a "Share with team" switch on each, and Add account. A tap offers Edit and Delete (with the web's confirm); the add and edit form is a sheet with the provider choice and credential fields, and editing reveals the saved values first.
- Connections: Linear and Figma with their source badge and line; Connect opens the provider's sign-in in the browser, and the row updates once it finishes; Disconnect and "Share with team" once connected.
- Shared: the credential fields (`@eva/shared/providerCredentials`) and connector status lines (`@eva/shared/connectorStatus`) move out of the web; both apps read them.
