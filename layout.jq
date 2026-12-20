def panel: { id: "chartroom", type: "block", hidden: true, size: { px: 460 }, min: 340, max: 600, content: { mod: "chartroom" } };
def button: { id: "chartroom-button", type: "block", size: { px: 108 }, window_drag: true, content: { mod: "chartroom", props: { button: true } } };
def before($id; $block): if any(.children[]; .id? == $id) then .children |= map(if .id? == $id then $block, . else . end) else .children += [$block] end;
def tabs_row: { id: "tabs-row", type: "row", resizable: false, children: [(del(.size) + { size: { weight: 1 } }), button] } + (if .size then { size: .size } else {} end);

def is_block: type == "object" and .type? == "block";
def tab_bar: first(paths(is_block and .id? == "tabs")) // first(paths(is_block and ((.content.mod? // "") | . == "tabs" or . == "terminals-bar"))) // null;
def with_button: tab_bar as $at | if $at == null then . else setpath($at; getpath($at) | tabs_row) end;

def arranging: ["type", "children", "gap", "divider", "resizable", "active", "header", "content", "window_drag"];
def as_row:
  if .type == "row" then .
  else (with_entries(select(.key as $key | any(arranging[]; . == $key)))) as $window
    | with_entries(select(.key as $key | any(arranging[]; . == $key) | not))
      + { type: "row", children: [$window + { id: "chartroom-wrap", size: { weight: 1 } }] }
  end;

if type != "object" or (.id? | type) != "string" then error("it is not a layout: its root has no id")
else as_row
  | if any(.. | objects; .id? == "tabs-row") then walk(if type == "object" and .id? == "tabs-row" then before("quarterdeck-button"; button) else . end) | before("quarterdeck"; panel)
    else with_button | before("quarterdeck"; panel)
    end
end
