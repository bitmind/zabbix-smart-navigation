# CLAUDE.md — Smart UI modules for Zabbix

Five Zabbix frontend modules (since 1.28 **Smart UI: Big picture for problems**, `big-picture/`, id `big_picture`, and since 1.29 **Smart UI: Usability pack**, `usability-pack/`, id `usability_pack`: see their sections): **Smart UI: Navigation panels** (`hostgrouptree/`: host/template group trees and
subfilter panels next to the native lists) and **Smart UI: Host group tree widget** (`hostgrouptree-widget/`, the *Host group
tree* dashboard navigation widget) and, since 1.26, **Smart UI: Dashboard menu** (`dashboard-menu/`, id
`dashboard_menu`: the main menu *Dashboards* item as a submenu). Only the display names changed, in 1.25 (*Smart navigation*) and 1.28 (*Smart UI*): module ids (`hostgrouptree`,
`hostgrouptree_widget`), folders, namespaces and storage keys are unchanged, on purpose (renaming them would make
Zabbix see new modules and drop the widgets already on dashboards). User-facing documentation: `README.md`. This file is the
developer handoff.

The maintainer writes in Italian: reply in Italian. Code, comments, commit messages and README are in English.

## Branch and releases

Only `main`, for **both Zabbix 7.0 and 8.0**: version differences are handled at runtime, never by branching code.
(Until 1.18.1 there was a `7.0` branch that differed only in manifest descriptions and README; it is merged and
frozen.)

For every release: bump `version` in **all five** manifests (same `X.Y.Z`, checked by `tools/package.sh`), add a row to the README "What's new" table,
then `tools/package.sh` (zips in `dist/`, not committed). Names: *Smart UI: …* (widget type:
*Host group tree*), author `bitmind`.

## Layout

The two modules are sibling folders named as their install folders (Zabbix scans only the first level of
`modules/`; a widget must be a module of type `widget`, and widget modules load their assets only on dashboards, so
the panel cannot live in the widget module).

```
hostgrouptree/                       panel -> <frontend>/modules/hostgrouptree
  manifest.json                      id hostgrouptree, namespace HostGroupTree, action hostgrouptree.data (layout.json)
  config.json                        module configuration (see below)
  Module.php                         empty CModule
  actions/HostGroupTreeData.php      JSON endpoint: tree, counters, access flags, form modes, config
  assets/js/hostgrouptree.js         everything client-side (one IIFE)
  assets/css/hostgrouptree.css
hostgrouptree-widget/                widget -> <frontend>/modules/hostgrouptree-widget
  manifest.json                      id hostgrouptree_widget, namespace HostGroupTreeWidget (PHP Modules\HostGroupTreeWidget),
                                     type widget, js_class CWidgetHostGroupTree, out _hostgroupid + _hostgroupids
  includes/WidgetForm.php            groupids (roots), exclude_groupids, severities, problems, show_suppressed,
                                     show_hosts (radio: HOSTS_NONE = 0 default, ALL = 1, ENABLED = 2; 0/1 keep the meaning
                                     of the former checkbox values)
  actions/WidgetView.php             tree + counters as CWidgetView vars (same node structure as the endpoint)
  assets/js/class.widget.js          the panel tree rewritten as a CWidget class
  assets/css/widget.css              the panel CSS with the hgtw- prefix (independent from the panel module)
dashboard-menu/                      dashboard menu -> <frontend>/modules/dashboard-menu
  manifest.json                      id dashboard_menu, namespace DashboardMenu; assets dashboard-menu.js/.css
  actions/DashboardMenuList.php      dashboardmenu.list: owner, sharing, popup menu of the listed dashboards + update CSRF token (JSON)
  actions/DashboardMenuUpdate.php    dashboardmenu.update: POST dashboard.update (name, properties) (JSON)
  Module.php                         onBeforeAction(): rebuilds the Dashboards item of menu.main
big-picture/                         Big picture -> <frontend>/modules/big-picture
  manifest.json                      id big_picture, namespace BigPicture, action bigpicture.data (layout.json)
  config.json                        component_tag, top_* (JSON with // comments on their own line)
  actions/BigPictureData.php         filter, API calls, JSON
  actions/BigPictureProblems.php     bigpicture.problems: list of the problems of a bar
  includes/Statistics.php            pure computations, tested
  assets/js/big-picture.js           button, view above the list, SVG charts, filter on click
usability-pack/                      Usability pack -> <frontend>/modules/usability-pack
  manifest.json                      id usability_pack, namespace UsabilityPack, action usabilitypack.menu, no assets
  config.json                        "<tweak id>": true|false
  Module.php                         TWEAKS, getAssets()
  assets/js/<id>.js, assets/css/<id>.css
tests/php/*_test.php                 PHP tests with stub classes
tests/mock/{panel,widget}_server.py  mock pages for the browser
tools/package.sh [ref]               dist/hostgrouptree-<v>.zip, hostgrouptree-widget-<v>.zip, hostgrouptree-all-<v>.zip
tools/deploy.sh <modules dir> [ref]  git archive of the modules into a modules/ folder, keeps config.json
```

Deploy and package use **committed** files (`git archive`): commit first.

## Architecture (keep these decisions)

- **Native pages are never replaced or copied.** The JS wraps the children of `<main>` (except the title header) in
  `.hgt-layout` = `aside.hgt-panel` + `.hgt-content`, and drives the native filter. Native list, paging, sorting,
  refresh and 8.0 table customizations keep working.
- Assets load on every page: the IIFE exits unless `zabbix.php?action=` is one of
  `host.view` (MODE `hosts`), `problem.view` (`problems`), `host.list` (`config`), plus early branches for
  `hostgroup.list`, `hostgroup.edit`, `maintenance.list`, `maintenance.edit` (form automation via `sessionStorage`).
  Nothing in kiosk mode.
- **Applying a group**: tab filter pages → set the active tab's `.multiselect[id^="groupids_"]` (jQuery
  `multiSelect('clean'|'addData')`) and click `.tabfilter-container button[name="filter_apply"]`; if nothing reacts in
  3 s, reload with the URL where only `groupids[]` is replaced. Data collection (classic filter) → resubmit the
  `form[name="zbx_filter"]` fields with `filter_groups[]` replaced and `filter_set=1`.
- Highlight follows the URL (`history.pushState/replaceState` are wrapped) → `computeSelectedPaths()`; `last_click`
  (localStorage) decides between a virtual parent and its only child, which produce the same filter.
- **Group tree**: nesting comes only from `/` in group names. Prefixes that are not groups (or not readable) are
  *virtual* nodes; a node's `cover` = its groupid, or the top-most real descendants for virtual nodes (the native
  filters include subgroups). Synthetic root `All` (`ROOT_PATH`) = empty filter.
- **Endpoint** (`hostgrouptree.data`, GET, CSRF disabled, `public function init()` — must be public for 7.0):
  counts are distinct hosts/events per subtree. Extra inputs: `problem_filter` (Problems page query → all filter
  fields applied through `CScreenProblem::getData()`, called with arguments **by parameter name** (`methodArguments()`:
  8.0 has `$column_options` before `$limit`); any failure is logged and falls back to `problem.get`; the period is the
  one of the time selector in the profile unless `filter_custom_time`), `mode=config` + `host_filter`
  (Data collection filter → host.get options; unavailable interfaces with the *Host availability* widget logic).
  Returns `sev_counts` and `host_masks` (bitmask of severities per host) so the JS applies the page Severity filter
  without another request.
- **Templates (MODE `templates`)**: same tree with template groups (`mode=templates` + `template_filter` →
  `getTemplateTree()`, number of templates in `hosts`, editable only); classic filter like `config`
  (`CLASSIC_FILTER`: `filter_groups[]`, `applyClassicFilter()`); no dots (`HAS_DOTS`), no row menu.
- **Items (MODE `items`, `item.list`)**: like Latest data (`NATIVE_SUB`: config only, the subfilter read from the
  page). `itemSubfilter()` finds the table of `span.subfilter` in the classic filter footer and marks it
  `.hgt-native-subfilter` (hidden by CSS). Values: `a.link-action[data-name="subfilter_<key>[]"][data-value]`;
  *Tags* (`tag: value`) regrouped by tag (`itemTagGroups()`, siblings = values of the tag). A click does not use the
  native link: `applyItemSubfilter()` rebuilds the native URL from `view._init_filter_values` + `zabbixUrl()` with
  single selection (the native handler only adds/removes one value). Same markup and `const view` in 7.0 and 8.0.
- **Users (MODE `users`)**: accordion like Latest data (`SUB_MODE`), data from `mode=users` + `user_filter`
  (`getUserCounts()`: roles counted with text fields + selected groups, groups with text fields + selected roles).
  `userSections()` builds the sections; items have `activate()` instead of a native link, which toggles the id in
  `filter_roles[]` / `filter_usrgrpids[]` and resubmits the classic filter. Sections: `user_roles` closed,
  `user_groups` open by default.
- **Expand/collapse all** is one header button (`updateFoldButton()`: collapse while any non-root group is open,
  otherwise expand); Alt+click on an arrow and `*` act on a whole branch (`toggleSubtree()`).
- **Latest data (MODE `latest`)**: no tree and no data request (only `config_only=1`). `renderSubfilter()` reads the
  native `table#latest-data-subfilter` (rows with `h3`; items `span.subfilter[.subfilter-enabled]` >
  `a.link-action[data-key][data-value]` + `sup`; `span.grey` = count 0; `...` = trimmed; tag values in
  `.subfilter-option-grid` with `label "tag: "`) and draws sections/accordions in `dom.tree`; a click calls
  `link.click()` (native `view.setSubfilter/unsetSubfilter`). A MutationObserver on `.tabfilter-content-container`
  redraws when the native subfilter changes. CSS hides `.tabfilter-subfilter` only while the panel is not collapsed.
  Accordion (no arrows, borders only between sections) with the **native markup** so the theme styles it: section
  titles are `h3`, values `span.subfilter > a.link-action` (grey: `span.grey`) with the count in `.hgt-col-count`
  on the right; a selected value puts `.subfilter-enabled` on the **row** (theme badge color on the whole row; the
  generic row hover excludes it); selected counts in headers are italic "(n)", only on closed headers; tag names
  bold. No "clear" button: the native filter Apply does
  not reset the subfilter, and the native page has none. Sections closed by default except `tags` (Tag values); tag groups open by default if in
  `subfilter_priority_tags` (case-insensitive, also listed first) or with selected values. State: `sub_sections`
  ({id: bool}), `sub_groups_v2` (`tag` open, `!tag` closed; v2 drops the 1.19.0 state). The native "Tags" section is
  shown as "Tag names". Markup identical in 7.0 and 8.0
  (`app/partials/monitoring.latest.subfilter.php`).
- **Form mode detection**: `getFormMode(action, popup_since)` asks `CRouter` whether `hostgroup.edit` /
  `maintenance.edit` use `layout.json` (popup) or a page (7.0 host groups are a page).
- **Look**: the native list is a `table.list-table` or, on 8.0 Monitoring pages, a div-based `.datatable`
  (background on `.datatable-body`, header cells `.datatable-cell-header`, rows `.datatable-cell-data`); it can be
  filled after the page script, so the style is copied again on `load` and after 1 s. 8.0 themes:
  `blue-theme`, `blue-classic-theme`, `dark-theme`, `dark-classic-theme`, `dark-blue-theme`, `hc-light`, `hc-dark`
  (CSS fallbacks list every dark one). `syncNativeStyle()` copies radius/border/shadow/background/header/row border from the native table into
  CSS variables (row border = most frequent visible `td` bottom border: Problems starts with timeline rows).
  Severity colors come from theme classes `na-bg … disaster-bg`, red text from `.red`, availability from
  `.status-red`; local fallbacks use `:where()` (zero specificity) so theme/custom colors always win.

## config.json

Keys: `pages` (object of booleans `monitoring_hosts`, `monitoring_problems`, `data_collection_hosts`, `monitoring_latest`, `data_collection_templates`, `users_users`, `data_collection_items`),
`show_column_headers`, `show_expand_collapse_buttons`, `open_forms_in_place`, `refresh_interval`,
`maintenance_period_minutes`, `problem_limit`. The file is JSON **with comments** (`stripJsonComments()` before
`json_decode`); every key has a comment in the shipped file. Read by `readConfig()` (merged over `CONFIG_DEFAULTS`,
wrong types ignored, objects merged key by key) and sent to the JS (`applyModuleConfig()`). Adding a key = PHP
`CONFIG_DEFAULTS` + JS `CFG` and `applyModuleConfig()` + `config.json` (with its comment) + README table.

`pages`: the panel is built before the config arrives, so a disabled page is detected at the first data response
(`removeLayout()` puts the native children back) and cached in localStorage `hostgrouptree.disabled_pages`. Cached
disabled pages build nothing and only call the endpoint with `config_only=1`; if enabled again, `boot()` runs.

**Never let a test write the real `config.json`** (1.14.0 shipped a test file by mistake): tests work on a copy
(`readConfig()` accepts a file path for that).

## Pitfalls already paid for

1. **Native popups and dialog ids.** Native form scripts find their dialog with `overlays_stack.getById(<id>)`;
   the id differs between versions and is not known for 8.0. Opening `PopUp()` with an invented id breaks the form
   (`this.overlay is undefined`, disabled Add button).
   - Host group form: opened in place by `openFormInPlace()`; a hook on `overlays_stack.getById` answers an unknown
     `hostgroup…` id with the dialog just opened and stores the id in localStorage `hostgrouptree.dialogueids`.
     The hook must **only return an overlay still in the DOM** (1.15.0 returned the closed one → second open did
     nothing). `open_forms_in_place: false` → fallback through the native list page.
   - Maintenance: opened by clicking the native *Create maintenance period* button on `maintenance.list`, then filled
     (name, groups, period via the native period dialog). Could move to `openFormInPlace()` once verified on 8.0.
2. **Do not inject anything into the tab filter row**: positions there differ in 8.0 and every attempt overlapped
   the filter tabs. Hidden panel = 14 px vertical strip, whole strip clickable.
3. Hidden strip: add `hgt-strip` before the first `applyPanelGeometry()` and never set `inert` on the panel
   (reload-while-hidden made the strip unclickable).
4. CSS `display: flex` overrides the `hidden` attribute: add `[hidden] { display: none }` for such elements.
5. Panel top aligns with the filter box: tab filter → bottom of the tab label; classic filter → top of the first
   opaque wide block (`filterBoxTop()`).
6. Height: sticky panel, `height = innerHeight − top − gap` with an equal negative bottom margin, so it never adds a
   scrollbar.
7. Keep `hostgrouptree.js` **ASCII-only** (non-ASCII as `\uXXXX`); module assets may be served without charset.
8. Group names are user data: always `textContent`, never `innerHTML` (only static SVG from `ICONS` uses innerHTML).

## Dashboard menu

- Menu: server side. `onBeforeAction()` runs for every module on every request, **after** the native
  `menu.main->setSelectedByAction()`: it works only when the menu is rendered (logged in, not kiosk, router layout
  `layout.htmlpage`, or a `CLegacyAction` that is not an image/map endpoint), so JSON/AJAX requests cost nothing.
- The item is found by action (`getAction() === 'dashboard.view'`), not by label (translated). `setSubMenu()` turns
  its link into `#`; aliases stay. Selection is redone on the new submenu (aliases
  `dashboard.view?dashboardid=<id>`, `dashboard.list`); `dashboard.view` without `dashboardid` uses the profile
  `web.dashboard.dashboardid`, like `CControllerDashboardView`. Only the top item gets `is-expanded` (unless the sidebar
  is compact): third-level menus are `position: fixed` popups placed by `CSidebar.updateSubmenuPosition()` on the
  expand event, one expanded server-side stays at `top: 0`.
- Names: `splitName()`: `//` → literal `/` (NUL placeholder), split at `/` into at most 3 parts, trimmed, an empty part → *Other* with the full name.
  Menus: submenus first, then dashboards; no menus at all → first `DIRECT_ITEMS` (5) on the first level.
- Dashboard leaves carry `data-dashboardid` / `data-name` (li): the JS reads them in DOM order for ‹ › on
  `dashboard.view` (breadcrumb `#dashboard-direct-link`: buttons appended to the *All dashboards* li, whose `/` is
  removed; the name is left as the native page shows it). Disabled while `.dashboard` has `dashboard-is-edit-mode`
  (CDashboard; MutationObserver). Classes `btn-icon zi-chevron-*` without `btn-small` (= time selector arrows).
- First-level labels (inside the sidebar) cut in PHP at `FIRST_LEVEL_LENGTH` (15) + ellipsis (`shortLabel()`): CSS
  cannot, the sidebar grows with the label. Popups: CSS ellipsis at 320px.
- `dashboard.list` (JS): native rows = checkbox, name (`td > div > a`), tags; header Name colspan 2. The JS adds
  `td.dm-menu` before the name, `td.dm-owner` and `td.dm-sharing` after it (header Sharing colspan 2, with the tags).
  Data from `dashboardmenu.list` (POST only for the number of ids, read-only; user.get / usergroup.get like the native
  dialogues). Action menu = `getMenuPopupDashboard()` with the data of `CMenuPopupHelper::getDashboard()` (arguments by
  parameter name, through reflection), without *Create new* (url `new=1`), *Properties* first: native
  `dashboard.properties.edit` dialogue, whose Apply calls `ZABBIX.Dashboard.applyProperties()` (set by the JS, the list
  page has no `ZABBIX.Dashboard`); the owner is sent to the API only when it changes (Super admin only). Sharing details = native hint box: `data-hintbox-contents` (7.0) **and**
  `data-hintbox-html` (8.0), HTML serialized from `textContent` nodes. The sharing dialogue does not reload the page:
  a MutationObserver reads the data again when it is removed (body on 7.0, a container on 8.0). 7.0 needs
  `class.calendar.js` for *Create new report* (`loadCalendar()`). Module actions check the CSRF token of the **full
  action name** (`CCsrfTokenHelper::get('dashboardmenu.update')`). `splitName()` is only in PHP.
- Dashboards: `dashboard.get` **without `limit`** (8.0 rejects the parameter: the call returns false and adds an
  error message); order `strnatcasecmp` (= `order_result`).
  `groupDashboards()` is tested in `tests/php/dashboard_menu_test.php`.
- Three menu levels are native (`.menu-main .submenu .submenu` in the themes, `CMenu`/`CMenuItem` JS recursive).
- Any exception is logged (`[dashboard-menu]`) and the native item stays.
- `onBeforeAction($action)` has **no parameter type**: the base is `CAction` on 7.0 and current 8.0 sources but
  `CController` on 8.0.0; a typed override that differs is a fatal error (blank page on every page until the folder
  is removed). Never add the type back.
- Router: 7.0 registers it as the `router` component, 8.0 only has `CRouter::getInstance()` (`router()` helper).

## Big picture

- *Monitoring › Problems* only; button before the `li` of `#export_csv` (absent in kiosk mode) that toggles the view:
  `div.bp-view` after `#monitoring_problem_filter`, above the native list, which is not touched. State in sessionStorage
  `bigpicture.active`. The first versions were a `<dialog>` overlay (dropped, closing it to change the filter was inconvenient)
  and a view in place of the list.
- Halo of the button (`initPulse()`): number of problems read from the native `.table-stats` (highest number, any
  language), once every time it goes over `PULSE_PROBLEMS`; color of the button itself.
- Reloaded on the DOM event `urlset.tabfilter` of the filter (Apply, tab change; the URL is already updated), on
  `timeselector.rangeupdate` (jQuery pub/sub; the profile is already updated) and every `CWebUser::getRefresh()` seconds
  (min 60). Old figures stay until the new ones arrive.
- Colors read from probe elements of the theme (`readTheme()`, severity classes included), charts are plain SVG/HTML, one
  tooltip element, outside of `.bp-container` (container queries: it would contain `position: fixed`).
- Data: POST of `location.search` to `bigpicture.data`. With `show` in the query (the tab filter writes all the fields in
  the URL) it is the whole filter, otherwise the selected tab of the profile is the base; the period is the one of the
  time selector in the profile, unless `filter_custom_time`. `CTabFilterProfile` is only read (`setInput()` may write).
- Problems from `CScreenProblem::getData()`, called with arguments **by parameter name**: 7.0 `($filter, $limit)`, 8.0
  `($filter, $column_options, $limit)`. It returns up to limit + 1 rows, newest first: more than limit = truncated.
  Then event.get (tags, r_eventid, acknowledged, suppressed) and event.get of the recovery events (clock, userid ≠ 0 =
  closed by a user).
- Two views: *Show: History* (its list contains the events **started** in the period, so "new" is the whole list) and the
  others (`history: false`: no period, timeline from the oldest problem; no resolved / unresolved / closed figures,
  "New problems" is "Problems").
- Undo: every click pushes a history entry (`history.state.bigpicture` = index) and an entry of `undo_stack` with the
  function that restores the changed field only; `popstate` (while the view is active) runs the last one
  and applies. The native filter only uses replaceState, but the 8.0 list pushes entries without a state (`page=`), so
  any step that is not surely Forward undoes one click. The stack is dropped when the filter tab changes and on reload.
- Apply on the home tab saves the filter in the user profile (`tabfilter.profile.update`): so does a click.
- *Actions*: alert.get on the problem and recovery events (like the native *Actions* column). A command alert has no
  script id: its message is `<host>:<command>` (`<host>:<script name>` for webhooks, `escalator.c`), matched with
  script.get; otherwise *Remote command*.
- *Top hosts*: `a.link-action[data-menu-popup]` with `CMenuPopupHelper::getHost()` (native delegated handler).
- The timeline is drawn for the width of the view and redrawn when it changes (ResizeObserver).
- Hover list of a bar: the statistics hold the newest 20 event ids of each bucket (`Statistics::timeline()`);
  `bigpicture.problems` renders them with the native `makeProblemsPopup()` (same signature in 7.0 and 8.0); the JS drops
  the *Tags* column, adds *Recovery time* and *Status* and sets the duration of the resolved problems (the native one always runs until now).
  Totals in its header: no tooltip on the bars.
- Panels in a 24 column grid, rows in `LAYOUT`; sizes of the user (columns per row, height per row) and collapsed panels in localStorage
  `bigpicture.layout`. One drag helper (`trackPointer()`): panel handles and timeline zoom.
- Buckets in the user time zone; days, weeks, months by calendar (daylight saving); the period is cut at "now".
- Click = native filter of the active tab + Apply (`filterAction(check, set)`: no action when the native filter cannot
  narrow the list to that value); time = `$.publish('timeselector.rangechange')`.

## Usability pack

- `Module::TWEAKS` is the list of the tweaks; `getAssets()` (overridden, same caller in 7.0 and 8.0) returns only the files
  of the enabled ones, so a disabled tweak costs nothing and needs no check in its JS.
- To add a tweak: an entry in `TWEAKS` (id = lowercase with underscores, never renamed: it is the option in the users'
  `config.json`), the same id with its default in `config.json`, `assets/js/<id>.js` / `assets/css/<id>.css`, and an
  item in the numbered list of the README (id, page, what it does). Numbers are not reused.
- **Pages**: `pages.js` is the only place that describes them (list, columns, filter fields); a new page is a new entry
  there (and its labels in `Module::STRINGS`), no change in the tweaks. A tweak does nothing where `UsabilityPack.page` is null.
- Shared helpers in `usability-pack.js` (`window.UsabilityPack`): translated native labels (`text()`, strings in
  `Module::STRINGS` through `getTranslationStrings()`), `onChange()` (one MutationObserver: callbacks run before painting
  and must be idempotent), `columns()` (8.0 datatable and 7.0 table), `fieldLabel()` (form grid and old form list).
- `problem_menu`: `$.ajaxPrefilter` sends `menu.popup` of type trigger to `usabilitypack.menu` (extends
  `CControllerMenuPopup`, adds the executable items and the CSRF token of `item.execute`) with `show_update_problem`; the global
  `getMenuPopupTrigger()` is wrapped, so the sections are changed before the native menu is drawn.
- `sort_last_value`: the requests of the list go to `usabilitypack.latestdata` (8.0: extends `CControllerLatestViewData`, whose
  `prepareData()` is private: sorted in `paginate()`) or `usabilitypack.latestrefresh` (7.0: `prepareData()`), only while the list
  is sorted by last value. 7.0 loads the page in the native order, then refreshes it.
- `hidden_problem_counts`: `usabilitypack.problemcounts` (filter and `CScreenProblem::getData()` code copied from Big picture).
- Icons of the objects: drawn in `usability-pack.css` (`up-icon-<object>`, 1px lines), added with `addIcon()`. Others: native icon
  font classes `zi-*` (check they exist in 7.0).
- One IIFE per tweak, independent of the others; it exits at once on the pages it does not handle.
- Existing installations keep their `config.json`: an id missing there uses the default of `TWEAKS`.

## Dashboard widget

- Code shared with the panel is **copied**, not imported: the widget must work without the page module. A change to
  the tree look/behavior goes to both `hostgrouptree/assets/` and `hostgrouptree-widget/assets/` (classes `hgt-` / `hgtw-`).
- `onInitialize()` runs inside the `CWidgetBase` constructor, before subclass private fields exist: initialize in
  `onStart()`.
- `setContents()` keeps one DOM (`#dom`) and re-renders; `onClearContents()` drops it (cover messages).
- Selection = set of row paths (empty = All), stored in sessionStorage `hostgrouptree.widget.selection.<dashboardid>`;
  open branches in localStorage `hostgrouptree.widget.tree.<dashboardid>`. Every widget of the dashboard reads them
  on `onActivate()` (page switch) and broadcasts if the selection changed; an unknown path falls back to All.
- Broadcast: `_hostgroupids` = union of the covers; `_hostgroupid` = first id; All = `[]`, or the covers of the top
  nodes when the form has roots/exclusions (`filtered`).
- Widget JS API checked identical in 7.0 and 8.0 (`ui/js/class.widget-base.js`, release/8.0 on GitHub).

## Assumptions not yet verified on a real 8.0

Menu links `hostinventories.php?filter_groups[]`, `host.list&filter_groups[]`, `maintenance.list&filter_groups[]`;
`filter_monitored_by` values (assumed equal to host `monitored_by`, `ZBX_MONITORED_BY_ANY` ignored);
maintenance form selectors (period *Add* button, period dialog
fields `timeperiod_type`, `period_days|hours|minutes`). Warnings are logged as `[hostgrouptree] …` in the console.

## Testing

No real Zabbix is reachable from the development machine/cloud. Before every commit:

- `php -l` on the changed PHP, `node --check` on the changed JS, ASCII check of the JS.
- `php tests/php/panel_config_test.php`, `php tests/php/widget_filter_test.php`, `php tests/php/dashboard_menu_test.php`, `php tests/php/big_picture_test.php` and `php tests/php/usability_pack_test.php` (stub classes, private static
  methods through reflection; `readConfig()` takes a file path so tests never touch the real `config.json`).
- `python3 tests/mock/panel_server.py` → `http://localhost:8765/zabbix.php?action=host.view`: Zabbix-like page and a
  fake `hostgrouptree.data` (`/set?page=<key>&v=0|1` toggles `pages`, `/calls` lists the requests).
- `python3 tests/mock/widget_server.py` → `http://localhost:8766/`: two widgets on a fake `CWidget`; `runChecks()` in
  the console replays the page switch scenario and returns `{ok, results}`.
- Reproduce a reported bug in a mock first, then fix. Older mocks (fake jQuery `multiSelect`, `PopUp` /
  `overlays_stack` for the in-place forms) were not kept: extend `panel_server.py` when needed.

The maintainer tests on Zabbix 8.0 (`http://192.168.64.9/zabbix/`) and 7.0 and reports with screenshots and console
output. To update a test install: `tools/deploy.sh <its modules folder>` (works on local or mounted folders).

## Ideas not done yet

- Create maintenance in place (same mechanism as the host group form).
- Optionally make the host count follow the page Severity filter (counts are totals today).
