# Sunroom

A calmer front end for the T3 Code desktop app, with a Home page, spaces for related chats, and a page for your skills.

> **Unofficial.** Sunroom is a personal project. It is not made by, endorsed by, or affiliated with T3 Tools, Inc.

![Home in light mode, with a greeting, a message box and a question waiting for an answer](screenshots/home-light.png)

![Home in dark mode](screenshots/home-dark.png)

## What it adds

- **Home.** See which chats need you, answer them there, and start a new chat with files attached.
- **Spaces.** Group chats that share a goal, give each space an emoji, and open a page for each one. You can drag chats in from the sidebar. A space can start empty. If you use several machines, choose which one saves new spaces.
- **Skills.** Search the skills your agent has, with each plugin's skills in their own section, read the full description, and start a chat with one.
- **A tidier sidebar.** Needs me, Spaces and Projects each show a count. You can drag projects into order and filter by project, space or environment. Snoozed and Settled stay fixed at the bottom. Each running chat shows how long its job has run, and a finished one shows the total until you open it. The total appears only if T3 Code was open on that device while the job ran.

| A space | Skills |
| --- | --- |
| ![A space page listing its chats](screenshots/space-light.png) | ![The skills page with one description open](screenshots/skills-light.png) |

## Before you install

- **It only fits [T3 Code 0.1.18](https://github.com/pingdotgg/t3code/releases/tag/v0.1.18).** Check yours under **About T3 Code**. Other versions may break. When T3 Code updates, switch back until this repo catches up.
- **Read the code first.** A custom front end runs with your desktop permissions. It can read your chats and run commands. Only use code you trust, including this.
- **You can always go back.** Choose **View → Restore Bundled Frontend**.

## Install

You need Git, Node.js 26.15.1 and about 7 GB of free space. The script is written for macOS and Linux, and has only been tested on macOS.

```sh
git clone https://github.com/shiryui/sunroom.git
cd sunroom
HOME_NAME="Alex" ./setup.sh
```

`HOME_NAME` is the name in the greeting. Leave it out for a greeting without a name.

If you use several machines, add `SPACES_ON="my-server"` to choose which one saves new spaces by default. Use the machine's name as T3 Code shows it. You can still pick another on the Spaces page.

The script downloads T3 Code 0.1.18 from its own repo, adds the files here, and builds it. Then:

1. In T3 Code, open **View → Use Custom Frontend…** and choose the `t3code/apps/web/dist` folder the script prints.
2. For spaces, turn on **Settings → Labs → Thread groups** on each machine you use.
3. For the colours, open **Settings → Appearance → Create theme** and import [`look/sunroom.json`](look/sunroom.json).
4. For one-line chat rows, open **Settings → Appearance → Sidebar thread rows**. Put the project icon, title, spacer and time on one line, and hide the rest. Or ask an agent in T3 Code to apply [`look/sidebar-row-layout.json`](look/sidebar-row-layout.json).

## How empty spaces are saved

T3 Code only knows about a space through its chats, so Sunroom saves a new space as an empty chat that it hides. No agent runs. Every device that runs Sunroom and connects to that machine shows the space. Standard T3 Code apps, including the phone app, show the empty chat as a normal row. Remove it with **Delete space** in Sunroom.

Sunroom also saves one for any space that lacks it, such as a space made on your phone, about 30 seconds after it sees the space. That keeps a space listed after you settle its last chat. It happens only while Sunroom is open and connected to the machine that saves new spaces.

Settling a whole space on your phone settles its empty chat too. Sunroom reopens it the next time it is open. If the machine that saves new spaces is an always-on Linux server, it can do that within about a minute instead. Copy the `server/` folder there and run `server/install.sh` as the user that runs T3 Code. It needs Python 3 and systemd. To remove it, run `systemctl --user disable --now sunroom-keep-spaces.timer`.

## What is in here

| Path | What it is |
| --- | --- |
| `overlay/` | New files, in the folders they are copied to |
| `changes.patch` | Edits to files T3 Code already has, except `routeTree.gen.ts`, which the build writes |
| `look/` | Colours and chat row layout |
| `setup.sh` | Downloads T3 Code, adds the changes and builds |
| `server/` | Optional timer that keeps spaces listed from an always-on Linux server |
| `checks/` | Checks that GitHub runs on every push and pull request |

T3 Code itself is not in this repo.

## Checks

Every push and pull request must install cleanly on T3 Code 0.1.18, pass lint, formatting, type checks and tests, and add no new code comments. After `./setup.sh`, run them yourself:

```sh
checks/t3code.sh lint
checks/t3code.sh test-client
checks/t3code.sh test-web
node checks/new-comments.mjs
python3 server/test_keep_spaces.py
```

The comment check reads committed changes only.

## Credits

- The idea, look and colours are based on [Glasshouse](https://www.harssha.design/blog/glasshouse) by Harssha Vardan. This is a separate build, not Glasshouse's code.
- Built on the source code of [T3 Code](https://github.com/pingdotgg/t3code) by T3 Tools, Inc.
- The heading font is [Newsreader](https://github.com/productiontype/Newsreader), under the [SIL Open Font License](overlay/apps/web/src/home/newsreader-LICENSE.txt).

## Licence

[MIT](LICENSE). It covers the code only, not T3 Tools' names or logos.
