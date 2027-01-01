# 0003: Pause animations while another app is in front

`lib/visibleAnimation.ts` pauses the working icon's spin, the text sweep and loading spinners when T3 Code's
window loses focus, and starts them again when it gets focus back.

Every moving frame costs the graphics process work, even when the window only sits behind or beside another
app. With Goodnotes in front and chats running, T3 Code used about 31% of one core, mostly drawing frames.

Focus is read from the top document, because a focused frame inside the page takes focus from its parent's
window while the app is still in front.
