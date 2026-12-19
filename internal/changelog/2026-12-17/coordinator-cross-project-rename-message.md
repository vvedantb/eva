# Coordinators can rename and message other projects

- A project coordinator can now call `rename_chat` on another project and `send_chat_message` to another project's coordinator chat. The person's repo access check is unchanged.
- Every other cross-project write from a coordinator stays refused (`projectTargetRefusal`, intents `rename` and `message` only). Child-task rules do not change.
- A cross-project message starts with "From project N coordinator:" so the receiver can tell it from a person's message. The refusal text names what is allowed.
