import { div, PathBuilder } from "gpui-kit";

const SIZE = 12;

// Herdr's own icons have none for saving, and it draws no SVG of this mod.
export function saveIcon(color) {
  const arrow = PathBuilder.stroke(1.3).move_to(6, 1).line_to(6, 7.5).move_to(3.2, 4.8).line_to(6, 7.6).line_to(8.8, 4.8).move_to(1, 8.6).line_to(1, 11).line_to(11, 11).line_to(11, 8.6);
  return div().relative().size(SIZE).child(window.paint_path(arrow.build(), color).absolute().top(0).left(0).size(SIZE));
}
