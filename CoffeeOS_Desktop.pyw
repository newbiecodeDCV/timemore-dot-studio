#!/usr/bin/env python3
"""
Bộ khởi chạy Ứng dụng Desktop độc lập (Không hiện cửa sổ đen CMD trên Windows).
Trên Windows: Nhấp đúp chuột trực tiếp vào file này hoặc cài icon ra Desktop qua Install_Desktop_App_Windows.bat.
"""
import os
import pathlib
import sys

os.chdir(pathlib.Path(__file__).resolve().parent)
sys.argv = [sys.argv[0], "--desktop"]

import server
server.main()
