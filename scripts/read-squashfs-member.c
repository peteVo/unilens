/* Private helper for inventory-selected-linux-pair.py. Requires optional local
 * libsquashfuse headers/library. Read from an inherited read-only descriptor;
 * never mount, execute, extract to disk, or open a path from the archive. */
#include <squashfuse/squashfuse.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/stat.h>
#include <unistd.h>

int main(int argc, char **argv) {
    if (argc != 5) return 1;
    alarm(10);  /* bound the helper even if a decoder stops writing to the pipe */
    int fd = atoi(argv[1]);
    size_t off = strtoul(argv[2], NULL, 10);
    size_t size = strtoul(argv[4], NULL, 10);
    if (fd < 3 || !off || !size || size > 256UL*1024*1024) return 1;
    sqfs fs;
    sqfs_inode inode;
    bool found = false;
    if (sqfs_init(&fs, fd, off) ||
        sqfs_inode_get(&fs, &inode, sqfs_inode_root(&fs)) ||
        sqfs_lookup_path(&fs, &inode, argv[3], &found) || !found ||
        !S_ISREG(sqfs_mode(inode.base.inode_type)) || inode.xtra.reg.file_size != size)
        return 2;
    char buf[64*1024];
    for (size_t pos = 0; pos < size;) {
        sqfs_off_t count = size-pos < sizeof(buf) ? size-pos : sizeof(buf);
        sqfs_off_t limit = count;
        if (sqfs_read_range(&fs, &inode, pos, &count, buf) ||
            count <= 0 || count > limit || fwrite(buf, 1, count, stdout) != (size_t)count)
            return 3;
        pos += (size_t)count;
    }
    sqfs_destroy(&fs);
    return fflush(stdout) == 0 ? 0 : 4;
}
