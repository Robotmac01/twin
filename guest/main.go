// twin-guest runs inside every copy. It has three commands:
//
//	twin-guest unpack  puts the app's folder in place
//	twin-guest serve   pretends to be the internet and records what is sent to it
//	twin-guest run     runs one app as an ordinary user and prints what it sent
//
// The machine has no network card. Every address in the world is routed to the
// loopback device, so whatever an app sends ends here and nowhere else.
package main

import (
	"fmt"
	"os"
)

func main() {
	if len(os.Args) < 2 {
		fail("usage: twin-guest unpack | serve | run")
	}
	var err error
	switch os.Args[1] {
	case "unpack":
		err = unpack(os.Args[2:])
	case "serve":
		err = serve(len(os.Args) > 2 && os.Args[2] == "--foreground")
	case "run":
		err = run(os.Args[2:])
	default:
		fail("unknown command " + os.Args[1])
	}
	if err != nil {
		fail(err.Error())
	}
}

func fail(why string) {
	fmt.Fprintln(os.Stderr, "twin-guest: "+why)
	os.Exit(1)
}
