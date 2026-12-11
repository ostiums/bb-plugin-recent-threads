# Recent Threads

A standalone BB plugin. On **New thread**, select a project to see its five most
recently archived chats below the composer. **More chats** shows five more.
Click **Recent chats** to collapse or expand the list. BB remembers that choice
for each project in the current client.

Select a chat to open its history. Use **Unarchive** inside the chat to reopen it.

## Local installation

Run these commands from the plugin directory.

```sh
npm ci
npm run typecheck
bb plugin build
bb plugin install . --yes
```
