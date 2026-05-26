rule detect_eicar {
    meta:
        description = "Detect EICAR test file"
        author = "DFIR Analyst"
        date = "2024"
    
    strings:
        $eicar = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
    
    condition:
        $eicar
} 