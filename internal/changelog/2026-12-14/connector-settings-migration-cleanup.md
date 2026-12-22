# Connector settings migration cleanup

After the production migration, removed the legacy connector switches from the repo schema and retired the one-off migration. Teams store the switches, and repos store the connector provider and optional scope.
