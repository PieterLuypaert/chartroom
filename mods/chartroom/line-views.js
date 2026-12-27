import { View, div } from "gpui-kit";
import { theme } from "herdr";

const COLORS = { all: "dim", lit: "accent", hot: "accent" };

class LineView extends View {
  init(props) {
    this.update(props);
  }

  update({ layer, parts }) {
    Object.assign(this, { layer, parts });
  }

  render() {
    const t = theme();
    return div().absolute().top(0).left(0).size_full().children(this.parts.map((part) => this.drawn(part, t, t[COLORS[this.layer]])));
  }
}

export class StrokesView extends LineView {
  drawn(path, _t, color) {
    return window.paint_path(path, color).absolute().top(0).left(0).size_full();
  }
}

export class RingsView extends LineView {
  drawn({ left, top, width, height, border }, t, color) {
    return div().absolute().left(left).top(top).w(width).h(height).rounded_full().border(border).border_color(color).bg(t.chrome);
  }
}
