#!/bin/bash
# render all pages of one pdf as grayscale png, long side 1200
n=$1
mkdir -p /tmp/render/$n
pdftoppm -scale-to 1200 -gray -png /tmp/dl/pdf/$n.pdf /tmp/render/$n/p 2>/dev/null
echo done $n $(ls /tmp/render/$n | wc -l)
