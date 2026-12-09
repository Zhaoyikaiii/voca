use std::io::{self, BufReader};

use voca_native::mcp::{resolve_default_db_path, McpServer};

fn parse_db_arg() -> Option<String> {
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--help" || arg == "-h" {
            eprintln!("voca-mcp: Model Context Protocol (stdio) server for Voca");
            eprintln!("Usage: voca-mcp [--db <path/to/vocab.db>]");
            eprintln!("Env:   VOCA_DB_PATH overrides the default Voca SQLite path.");
            std::process::exit(0);
        }
        if let Some(val) = arg.strip_prefix("--db=") {
            return Some(val.to_owned());
        }
        if arg == "--db" {
            return args.next();
        }
    }
    None
}

fn main() {
    let explicit = parse_db_arg();
    let db_path = resolve_default_db_path(explicit.as_deref());
    let mut server = match McpServer::open(Some(&db_path)) {
        Ok(srv) => srv,
        Err(err) => {
            eprintln!("voca-mcp failed to open {}: {err}", db_path.display());
            std::process::exit(1);
        }
    };

    let stdin = io::stdin();
    let stdout = io::stdout();
    if let Err(err) = server.serve_stdio(BufReader::new(stdin.lock()), stdout.lock()) {
        eprintln!("voca-mcp error: {err}");
        std::process::exit(1);
    }
}
