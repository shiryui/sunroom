# 0005: Reopen hidden chats on the server

`useKeepSpaces.ts` only runs while a desktop is open. `server/keep_spaces.py` runs every minute on the machine
that holds the hidden chats, so a space settled from the phone comes back without one.

It reads T3 Code's database without writing to it, and makes the change through `t3 thread unsettle`, the
supported command. Reading the database avoids starting that command and a login session every minute. If an
update changes the table, the script fails and systemd records it.

It cannot create a hidden chat. T3 Code's command line starts an agent with every new chat, so the desktop
still creates one, once per space.
