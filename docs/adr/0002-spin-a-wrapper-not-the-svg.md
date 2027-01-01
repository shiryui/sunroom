# 0002: Spin a wrapper, not the SVG

The working icon in `SidebarThreadRow.tsx` turns by animating a `<span>` around the SVG.

Animating the `<svg>` element itself makes Chromium redo the whole window's layers on the main thread for
every frame, 120 times a second on a ProMotion screen. Animating an HTML wrapper leaves the turn to the
compositor. In a trace of a small test page, main-thread redraws fell from 120 a second to none.

The 6 second turn uses `steps(180)`, which is 30 updates a second. Each step moves the icon's edge about half
a screen pixel, so it still looks smooth, and it cost about 35-40% less CPU than 120 updates a second in the
test page. 15 updates a second saved nothing more.
