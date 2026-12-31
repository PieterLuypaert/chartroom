const NODE_BUILTINS = new Set(["assert", "async_hooks", "buffer", "child_process", "cluster", "crypto", "dns", "events", "fs", "http", "http2", "https", "module", "net", "os", "path", "perf_hooks", "process", "querystring", "readline", "stream", "string_decoder", "timers", "tls", "url", "util", "v8", "vm", "worker_threads", "zlib"]);
const JVM_PLATFORM = new Set(["java", "javax", "kotlin", "jdk", "android"]);
const RUST_OWN = new Set(["std", "core", "alloc", "proc_macro", "test", "crate", "self", "super"]);
const PYTHON_STDLIB = new Set(["__future__", "abc", "aifc", "annotationlib", "argparse", "array", "ast", "asynchat", "asyncio", "asyncore", "atexit", "audioop", "base64", "bdb", "binascii", "bisect", "builtins", "bz2", "cProfile", "calendar", "cgi", "cgitb", "chunk", "cmath", "cmd", "code", "codecs", "codeop", "collections", "colorsys", "compileall", "compression", "concurrent", "configparser", "contextlib", "copy", "copyreg", "crypt", "csv", "ctypes", "curses", "dataclasses", "datetime", "dbm", "decimal", "difflib", "dis", "distutils", "doctest", "email", "encodings", "ensurepip", "enum", "errno", "faulthandler", "fcntl", "filecmp", "fileinput", "fnmatch", "fractions", "ftplib", "functools", "gc", "getopt", "getpass", "gettext", "glob", "graphlib", "grp", "gzip", "hashlib", "heapq", "hmac", "html", "http", "imaplib", "imghdr", "imp", "importlib", "inspect", "io", "ipaddress", "itertools", "json", "keyword", "lib2to3", "linecache", "locale", "logging", "lzma", "mailbox", "mailcap", "marshal", "math", "mimetypes", "mmap", "modulefinder", "msilib", "msvcrt", "multiprocessing", "netrc", "nis", "nntplib", "numbers", "operator", "optparse", "os", "ossaudiodev", "parser", "pathlib", "pdb", "pickle", "pickletools", "pipes", "pkgutil", "platform", "plistlib", "poplib", "posix", "posixpath", "pprint", "profile", "pstats", "pty", "pwd", "py_compile", "pyclbr", "pydoc", "pyexpat", "queue", "quopri", "random", "re", "readline", "reprlib", "resource", "rlcompleter", "runpy", "sched", "secrets", "select", "selectors", "shelve", "shlex", "shutil", "signal", "site", "smtpd", "smtplib", "sndhdr", "socket", "socketserver", "spwd", "sqlite3", "stat", "statistics", "string", "stringprep", "struct", "subprocess", "sunau", "symbol", "symtable", "sys", "sysconfig", "syslog", "tabnanny", "telnetlib", "tempfile", "termios", "textwrap", "threading", "time", "token", "tokenize", "tomllib", "trace", "traceback", "tracemalloc", "tty", "turtle", "types", "typing", "unicodedata", "unittest", "urllib", "uu", "uuid", "venv", "warnings", "wave", "weakref", "webbrowser", "winreg", "winsound", "wsgiref", "xdrlib", "xml", "xmlrpc", "zipapp", "zipfile", "zipimport", "zlib", "zoneinfo"]);

const RUBY_STDLIB = new Set(["json", "set", "net", "uri", "yaml", "psych", "csv", "time", "date", "fileutils", "securerandom", "digest", "logger", "open3", "optparse", "pathname", "tempfile", "tmpdir", "erb", "bigdecimal", "benchmark", "English", "socket", "stringio", "timeout", "openssl", "base64", "pp", "forwardable", "singleton", "ostruct", "shellwords", "monitor", "observer", "zlib", "open-uri", "etc", "io", "ripper", "coverage", "objspace", "weakref", "delegate", "abbrev", "find", "prettyprint", "rbconfig", "resolv", "strscan", "syslog", "thread", "matrix", "prime", "rubygems", "bundler"]);

const ELIXIR_OWN = new Set(["Kernel", "Enum", "Stream", "List", "Map", "MapSet", "Keyword", "String", "Integer", "Float", "Tuple", "Range", "Atom", "Function", "IO", "File", "Path", "System", "Process", "Port", "Node", "Code", "Module", "Macro", "Access", "Agent", "Task", "GenServer", "Supervisor", "DynamicSupervisor", "Registry", "Application", "Logger", "Date", "DateTime", "NaiveDateTime", "Time", "Calendar", "URI", "Base", "Regex", "Exception", "Inspect", "Protocol", "Record", "Bitwise", "Version", "Config", "ExUnit", "Mix", "IEx", "EEx"]);

const SWIFT_OWN = new Set(["Swift", "Foundation", "FoundationNetworking", "Dispatch", "Darwin", "Glibc", "os", "OSLog", "Observation", "SwiftUI", "SwiftUICore", "UIKit", "AppKit", "WatchKit", "Combine", "SwiftData", "CoreData", "CoreGraphics", "CoreImage", "CoreLocation", "CoreML", "CoreMotion", "CoreBluetooth", "CoreText", "CoreAnimation", "QuartzCore", "MapKit", "AVFoundation", "AVKit", "Photos", "PhotosUI", "WebKit", "Charts", "WidgetKit", "StoreKit", "CloudKit", "Security", "CryptoKit", "Network", "UserNotifications", "Vision", "NaturalLanguage", "Speech", "ARKit", "RealityKit", "SceneKit", "SpriteKit", "GameKit", "HealthKit", "Contacts", "EventKit", "LocalAuthentication", "AuthenticationServices", "Metal", "MetalKit", "Accelerate", "simd", "XCTest", "Testing", "PackageDescription"]);

export const isPythonOwn = (name) => PYTHON_STDLIB.has(name);

export function packageOf(spec, lang) {
  if (lang === "js") {
    if (spec.startsWith("node:") || spec.startsWith("bun:")) return null;
    const name = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
    return NODE_BUILTINS.has(name) ? null : name;
  }
  if (lang === "python") {
    const name = spec.split(".")[0];
    return name && !PYTHON_STDLIB.has(name) ? name : null;
  }
  if (lang === "go") return spec.includes(".") ? spec.split("/").slice(0, 3).join("/") : null;
  if (lang === "php") return spec.includes("\\") && !spec.startsWith("App\\") ? spec.split("\\")[0] : null;
  if (lang === "jvm") {
    const parts = spec.replace(/\.\*$/, "").split(".");
    const firstClass = parts.findIndex((part) => /^[A-Z]/.test(part));
    const folders = firstClass > 0 ? parts.slice(0, firstClass) : parts;
    return JVM_PLATFORM.has(parts[0]) ? null : folders.slice(0, 2).join(".");
  }
  if (lang === "rust") {
    const name = spec.replace(/^::/, "").split("::")[0];
    return RUST_OWN.has(name) ? null : name;
  }
  if (lang === "dart") return /^package:(\w+)/.exec(spec)?.[1] ?? null;
  if (lang === "ruby") {
    const name = spec.split("/")[0];
    return RUBY_STDLIB.has(name) ? null : name;
  }
  if (lang === "swift") return SWIFT_OWN.has(spec) ? null : spec;
  if (lang === "elixir") {
    const name = spec.split(".")[0];
    return ELIXIR_OWN.has(name) ? null : name;
  }
  if (lang === "csharp") return spec === "System" || spec.startsWith("System.") ? null : spec.split(".").slice(0, 2).join(".");
  return null;
}
