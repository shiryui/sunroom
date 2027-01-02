# 0004: Keep a space after its last chat is settled

T3 Code drops a group from the sidebar and the move menus once every chat in it is settled. `useKeepSpaces.ts`
saves an empty hidden chat for each space that has none, as a new empty space already does, and reopens that
chat if someone settles it. Settling a whole group in the phone app settles the hidden chat too.

It waits 30 seconds. Deleting a space removes the hidden chat and ungroups the others one by one, on each
machine, so a space that is halfway through deletion looks like one that was never saved.

It saves only while the machine chosen for spaces is connected and up to date. Otherwise the hidden chat may
exist there unseen, and a second one would be saved elsewhere.

Each space is tried once per start. Archiving the hidden chat on the phone therefore opts a space out: its id
is taken, so the server refuses a new one.
