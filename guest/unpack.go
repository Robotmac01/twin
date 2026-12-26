package main

import (
	"archive/tar"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

// unpack puts the app's folder in place for the app's user, and removes the archive.
// The image may have no tar of its own.
func unpack(args []string) error {
	if len(args) != 2 {
		return errors.New("usage: twin-guest unpack FILE.tar FOLDER")
	}
	f, err := os.Open(args[0])
	if err != nil {
		return err
	}
	defer f.Close()
	if err := os.MkdirAll(args[1], 0o755); err != nil {
		return err
	}
	// Nothing in the archive can reach outside this folder, whatever its names and links say.
	root, err := os.OpenRoot(args[1])
	if err != nil {
		return err
	}
	defer root.Close()
	if err := root.Chown(".", appUser, appUser); err != nil {
		return err
	}
	for t := tar.NewReader(f); ; {
		h, err := t.Next()
		if err == io.EOF {
			return os.Remove(args[0])
		}
		if err != nil {
			return err
		}
		name := filepath.Clean(h.Name)
		if name == "." {
			continue
		}
		mode := os.FileMode(h.Mode) & 0o777
		switch h.Typeflag {
		case tar.TypeDir:
			err = root.MkdirAll(name, mode|0o700)
		case tar.TypeSymlink:
			err = root.Symlink(h.Linkname, name)
		case tar.TypeReg:
			if err = root.MkdirAll(filepath.Dir(name), 0o755); err == nil {
				var out *os.File
				if out, err = root.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, mode); err == nil {
					_, err = io.Copy(out, t)
					err = errors.Join(err, out.Close())
				}
			}
		default:
			err = fmt.Errorf("%s is neither a file, a folder nor a link", name)
		}
		if err == nil {
			err = root.Lchown(name, appUser, appUser)
		}
		if err != nil {
			return err
		}
	}
}
