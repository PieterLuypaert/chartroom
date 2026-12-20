import { describe, expect, test } from "bun:test";
import { extract, langOf } from "../draw/extract.js";
import { namesWritten, urlOf } from "../draw/extract/text.js";

describe("extract", () => {
  test("reads the titles of the tests a file holds, in each language, at most 60", () => {
    const js = 'describe("tides", () => {\n  it("reads a port", () => {});\n  test.skip(\'skips a storm\', () => {});\n  const ok = /x/.test("not a test");\n  it(`handles ${kind}`, () => {});\n});\n';
    expect(extract("tides.test.ts", js).tests).toEqual(["tides", "reads a port", "skips a storm", "handles ${kind}"]);
    const python = "def test_reads_port():\n    pass\n\nasync def test_waits():\n    pass\n\nclass TestTides:\n    def test_inside(self):\n        pass\n\ndef helper():\n    pass\n";
    expect(extract("test_tides.py", python).tests).toEqual(["test_reads_port", "test_waits", "TestTides", "test_inside"]);
    expect(extract("tides_test.go", "package tides\n\nfunc TestReadsPort(t *testing.T) {}\n\nfunc helper() {}\n").tests).toEqual(["TestReadsPort"]);
    const java = "class TidesTest {\n  @Test\n  void readsPort() {}\n\n  @Test\n  @DisplayName(\"storm\")\n  public void ignoresStorm() {}\n\n  void helper() {}\n}\n";
    expect(extract("TidesTest.java", java).tests).toEqual(["readsPort", "ignoresStorm"]);
    expect(extract("TidesTest.kt", "class TidesTest {\n    @Test\n    fun `reads a port`() {}\n}\n").tests).toEqual(["reads a port"]);
    expect(extract("tides.rs", "#[test]\nfn reads_port() {}\n\n#[tokio::test]\nasync fn waits() {}\n\nfn helper() {}\n").tests).toEqual(["reads_port", "waits"]);
    const dart = "void main() {\n  group('tides', () {\n    test(\"reads a port\", () {});\n    testWidgets('shows the chart', (tester) async {});\n    expect(x.test('no'), isTrue);\n  });\n}\n";
    expect(extract("test/tides_test.dart", dart).tests).toEqual(["tides", "reads a port", "shows the chart"]);
    const csharp = "public class TidesTests\n{\n    [Fact]\n    public void ReadsAPort() {}\n\n    [Theory]\n    [InlineData(1)]\n    public async Task WaitsForTheTide(int hours) {}\n\n    [TestCase(\"a\")]\n    [TestCase(\"b\")]\n    public void Sails(string name) {}\n\n    [TestMethod]\n    void Anchors() {}\n\n    public void Helper() {}\n}\n";
    expect(extract("Tests/TidesTests.cs", csharp).tests).toEqual(["ReadsAPort", "WaitsForTheTide", "Sails", "Anchors"]);
    const rspec = 'RSpec.describe Orders::Checkout do\n  context "with a coupon" do\n    it("takes it off") { }\n    it { is_expected.to be_valid }\n  end\n  describe ".total" do\n  end\nend\n';
    expect(extract("spec/orders/checkout_spec.rb", rspec).tests).toEqual(["Orders::Checkout", "with a coupon", "takes it off", ".total"]);
    const minitest = 'class CheckoutTest < ActiveSupport::TestCase\n  test "places an order" do\n  end\n\n  def test_refunds\n  end\nend\n';
    expect(extract("test/checkout_test.rb", minitest).tests).toEqual(["places an order", "test_refunds"]);
    const exunit = 'defmodule Shop.OrdersTest do\n  use Shop.DataCase\n  describe "create_order/1" do\n    test "saves an order", %{conn: conn} do\n    end\n  end\n  defp test_helper, do: :ok\nend\n';
    expect(extract("test/shop/orders_test.exs", exunit).tests).toEqual(["create_order/1", "saves an order"]);
    const xctest = "final class OrderTests: XCTestCase {\n    override func setUp() {}\n    func testTotalsAnOrder() throws {}\n    func helper() {}\n}\n";
    expect(extract("Tests/ShopTests/OrderTests.swift", xctest).tests).toEqual(["testTotalsAnOrder"]);
    const testing = '@Suite struct Checkout {\n    @Test("takes a coupon off") func coupon() {}\n    @Test(.tags(.fast)) func refunds() async throws {}\n    @Test("with \\(arguments)", arguments: [1, 2]) func many(n: Int) {}\n    @Test func plain() {}\n}\n';
    expect(extract("Tests/ShopTests/Checkout.swift", testing).tests).toEqual(["takes a coupon off", "refunds", "with \\(arguments)", "plain"]);
    const many = Array.from({ length: 70 }, (_, index) => `it("case ${index}", () => {});`).join("\n");
    expect(extract("many.test.js", many).tests).toHaveLength(60);
    expect(extract("plain.ts", "export const x = 1;\n").tests).toEqual([]);
  });

  test("numbers the lines of a big file's requests and routes as fast as a small one's", () => {
    const text = Array.from({ length: 60000 }, (_, index) => `export const get${index} = () => fetch("/api/tides/${index}");`).join("\n");
    const started = performance.now();
    const found = extract("src/client.ts", text);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(found.requests).toHaveLength(60000);
    expect(found.requests.at(-1)).toMatchObject({ path: "/api/tides/59999", line: 60000 });
    expect(extract("app.py", `import x\n\n@app.get("/a")\ndef a(): pass\n\n\n@app.post("/b")\ndef b(): pass\n`).routes.map((route) => route.line)).toEqual([3, 7]);
  });

  test("reads the programs a file runs, in each language, by the name written in the call", () => {
    const programs = (path, text) => extract(path, text).programs;
    const js = 'const run = Bun.spawn(["git", "-C", dir]);\nconst top = await exec("git", ["rev-parse"]);\nexecSync("docker compose up");\nawait $`ffmpeg -i ${a}`;\nexecFileSync("herdr-app", ["check"]);\n';
    expect(programs("src/run.ts", js)).toEqual(["git", "docker", "ffmpeg", "herdr-app"]);
    expect(programs("tools/run.py", 'subprocess.run(["git", "status"])\nos.system("convert a.png b.jpg")\n')).toEqual(["git", "convert"]);
    expect(programs("cmd/run.go", 'out, _ := exec.CommandContext(ctx, "docker", "ps").Output()\n')).toEqual(["docker"]);
    expect(programs("src/run.rs", 'let out = Command::new("git").arg("log").output();\n')).toEqual(["git"]);
    expect(programs("src/Run.java", 'new ProcessBuilder("git", "log");\nRuntime.getRuntime().exec("ffmpeg -i x");\n')).toEqual(["git", "ffmpeg"]);
    expect(programs("src/run.php", '$log = shell_exec("git log");\n')).toEqual(["git"]);
  });

  test("leaves out shells, runtimes, a database's exec, a pattern's exec and a program held in a variable", () => {
    const text = 'exec("sh", ["-c", SNIPPET]);\nexec("bun", [script, payload]);\ndb.exec("create table tides (port text)");\n/x/.exec("git");\nspawn(CLAUDE, args);\n';
    expect(extract("src/run.ts", text).programs).toEqual([]);
    expect(extract("src/run.php", '$pdo->exec("delete from tides");\npassthru(\'bin/console tides:dump\', $code);\n').programs).toEqual([]);
  });

  test("leaves out a call shown in a comment", () => {
    const text = '// for example exec("git", ["log"])\n/**\n * Bun.spawn(["docker", "ps"])\n */\nrun(); // then execSync("make all")\nexecSync("make all");\n';
    expect(extract("src/run.ts", text).programs).toEqual(["make"]);
    expect(extract("tools/run.py", '# subprocess.run(["git", "log"])\nsubprocess.run(["rsync", "-a"])\n').programs).toEqual(["rsync"]);
  });

  test("reads the names code writes, dotted and :: names whole, none from comment lines", () => {
    expect(namesWritten("x = Orders::Checkout.new(order)\n# Gone\n  // Refund\nShop.Orders.Order.Create(a.Total)\n")).toEqual(["Orders::Checkout", "Shop.Orders.Order.Create"]);
  });

  test("leaves Scala and Groovy unread", () => {
    expect(extract("src/Main.scala", "package shop\nimport shop.orders._\nclass Main\n").imports).toEqual([]);
  });

  test("knows code from other files", () => {
    expect([langOf("a/b.tsx"), langOf("x.py"), langOf("run.sh"), langOf("README.md"), langOf("logo.png")]).toEqual(["js", "python", "shell", null, null]);
  });

  test("keeps an address's path, its variable parts as :p", () => {
    expect(urlOf("${base}/orders/${id}?full=1")).toEqual({ host: null, path: "/orders/:p" });
    expect(urlOf("https://api.stripe.com")).toEqual({ host: "api.stripe.com", path: "/" });
    expect(urlOf("${url}")).toBeNull();
  });

  test("keeps the path of an address whose host or port is a variable", () => {
    expect(urlOf("http://${host}/orders")).toEqual({ host: null, path: "/orders" });
    expect(urlOf("http://localhost:${PORT}/api/orders")).toEqual({ host: "localhost", path: "/api/orders" });
  });
});
